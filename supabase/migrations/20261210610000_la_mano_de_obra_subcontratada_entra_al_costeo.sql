-- =============================================================================
-- LA MANO DE OBRA SUBCONTRATADA ENTRA AL COSTEO DE SU CÓDIGO, CON SU NOMBRE
-- -----------------------------------------------------------------------------
-- Desde la migración 20261201500000, Recursos Humanos lleva los subcontratos de
-- mano de obra (los soldadores y demás oficios que el taller contrata por fuera
-- para un código interno). El hilo de ese cambio dejó fuera, a propósito, cómo
-- entra su costo: hasta hoy el costeo sumaba solo los recibos por honorarios,
-- y los mezclaba con los subcontratos de Administración bajo «Subcontratos».
-- El 2026-12-10 había en producción diez subcontratos de mano de obra vigentes
-- y ningún recibo: sus OT decían S/ 0 de ese trabajo.
--
-- StudioGRCI lo pidió el 2026-12-10: «el costo de los subcontratos debe entrar
-- al costeo de cada OT o código interno, etiquetado como mano de obra
-- subcontratada». Y eligió que entre lo pactado desde que se registra, como la
-- OS aprobada que todavía no se paga.
--
-- Lo que cambia, solo para los subcontratos de tipo MANO_OBRA:
--   * Cada recibo vigente suma por su bruto, como antes, pero con su fuente
--     propia: MANO_OBRA_SUBCONTRATADA (Tesorería ya lo pagó) y
--     MANO_OBRA_SUBCONTRATADA_POR_PAGAR (espera su pago).
--   * Lo pactado que todavía no tiene recibo también suma, mientras el
--     subcontrato esté VIGENTE: MANO_OBRA_SUBCONTRATADA_POR_RECIBIR, por el
--     monto pactado menos los recibos vigentes, en la moneda del subcontrato y
--     con la fecha de su inicio (o la de su registro, si no la tiene). Así el
--     costo del subcontrato es lo pactado, o lo facturado si se pasó de él.
--     Terminado, ya no recibe recibos (registrar_recibo_honorarios lo
--     rechaza): su costo es lo que se facturó. Anulado, no cuesta nada.
--   * En Resultados y en Gasto operativo forman su propio grupo,
--     MANO_OBRA_SUBCONTRATADA, aparte de la mano de obra propia y de los
--     subcontratos de Administración.
--   * La lista de Códigos internos los trae aparte, por código, en
--     `mano_obra_subcontratada` (codigos_internos_mano_obra_subcontratada), y
--     `codigos_internos_subcontratos` queda con los de Administración.
--
-- Lo que NO cambia: los subcontratos de tipo OTRO (Administración) siguen
-- sumando solo sus recibos, con SUBCONTRATOS y SUBCONTRATOS_POR_PAGAR. La mano
-- de obra propia (MANO_OBRA, el tareo) no cambia. Los cierres ya hechos no se
-- tocan: su costo quedó congelado.
--
-- Las tres fuentes nuevas suman al costo donde ya sumaban las de los
-- subcontratos: codigos_internos_costo_calculado, cerrar_costeo_codigo,
-- gasto_operativo_lineas_calculado y resultados_metal_work. El cambio en cada una
-- es solo esa lista (y el grupo y el área en las dos últimas): el resto del
-- cuerpo es el de producción, palabra por palabra.
--
-- Nada se borra ni cambia de firma: el conector de producción no lo deja pasar.
-- =============================================================================

-- 0. Antes de reemplazar nada --------------------------------------------------------------
-- Cada función que se vuelve a definir tiene que ser la que el repositorio conoce
-- (su texto antes o después de este cambio). Si alguna se cambió a mano en la base,
-- se detiene en vez de pisar ese cambio sin que nadie lo vea.
do $$
declare
  conocidas constant jsonb := '{
    "cerrar_costeo_codigo(text,text)": ["2627991f1c51e3b5c169b667bb50f717", "2865fefb6c3bd443fc4e2721498d6dbb"],
    "codigo_interno_lineas_subcontrato(text)": ["9cd399dcc162f4b417c2baf7129e8cd5", "6009f4f5e059c4db1910c1f59db7e19a"],
    "codigos_internos_costo_calculado(text)": ["504d6ac0621c44abaac2e5327a23f0bc", "bb161aca193fc68361cee063d7d22d72"],
    "codigos_internos_lista()": ["854f2f092436387ca82c8a8cb8dad2a1", "fc7cb15e273f014c8aa1d5cb79197aaf"],
    "codigos_internos_subcontratos()": ["fd537fbe92772e0121d78affdc7bbbe0", "7a9ecdbc74fe16b8aab1ec99b7436c30"],
    "gasto_operativo_lineas_calculado(date,date)": ["578094e260f8d8d83205dfd1a15d9594", "2ae3b8c3e1b7785f491e04e578faf38a"],
    "resultados_metal_work(date,date)": ["273b7226ad420a0ca0865394ed78e7c4", "7df6c49ad7abbe5202126978d7438c0c"]
  }';
  firma text;
  huella text;
begin
  for firma in select jsonb_object_keys(conocidas) loop
    select md5(replace(p.prosrc, E'\r', '')) into huella
      from pg_proc p where p.oid = to_regprocedure('public.' || firma);
    if huella is null then
      raise exception 'Falta la función %: esta base no tiene las migraciones anteriores.', firma;
    end if;
    if not conocidas -> firma ? huella then
      raise exception 'La función % no es la que conoce el repositorio (se cambió a mano): no se reemplaza. Avisa antes de seguir.', firma;
    end if;
  end loop;
end $$;

-- 1. Las líneas de los subcontratos: la mano de obra con su nombre, y lo pactado sin recibo ---------
-- Sigue en plpgsql (check 490) y sin pedir permiso: la llaman las funciones del costeo,
-- que piden el suyo.
create or replace function public.codigo_interno_lineas_subcontrato(p_codigo text)
returns table (codigo text, fuente text, fecha date, concepto text, detalle text, cantidad numeric, unidad text,
               horas numeric, precio_unitario numeric, moneda text, monto numeric, sin_precio integer,
               documento text, referencia_id uuid)
language plpgsql stable set search_path to 'public' as $function$
#variable_conflict use_column
begin
  return query
  -- Cada recibo por honorarios vigente, por su bruto: pagado o por pagar.
  select public.normalizar_codigo_interno(s.codigo_interno),
         case when s.tipo = 'MANO_OBRA'
              then case when p.id is null then 'MANO_OBRA_SUBCONTRATADA_POR_PAGAR' else 'MANO_OBRA_SUBCONTRATADA' end
              else case when p.id is null then 'SUBCONTRATOS_POR_PAGAR' else 'SUBCONTRATOS' end
         end,
         r.fecha_emision,
         coalesce(nullif(btrim(r.concepto), ''), s.descripcion)::text,
         (s.numero || ' · ' || x.nombre)::text,
         1::numeric, 'recibo'::text, null::numeric,
         r.monto_bruto, r.moneda::text, r.monto_bruto, 0, r.numero::text, r.id
    from public.recibos_honorarios r
    join public.subcontratos s on s.id = r.subcontrato_id
    join public.subcontratistas x on x.id = s.subcontratista_id
    left join public.pagos_recibo_honorarios p on p.recibo_id = r.id and p.anulado_en is null
   where r.anulado_en is null
     and (public.normalizar_codigo_interno(p_codigo) is null
          or public.normalizar_codigo_interno(s.codigo_interno) = public.normalizar_codigo_interno(p_codigo))
  union all
  -- Lo pactado de un subcontrato de mano de obra vigente que todavía no tiene recibo.
  select public.normalizar_codigo_interno(s.codigo_interno),
         'MANO_OBRA_SUBCONTRATADA_POR_RECIBIR'::text,
         coalesce(s.fecha_inicio, (s.creado_en at time zone 'America/Lima')::date),
         s.descripcion::text,
         (s.numero || ' · ' || x.nombre)::text,
         1::numeric, 'saldo'::text, null::numeric,
         (s.monto - coalesce(rc.bruto, 0))::numeric, s.moneda::text, (s.monto - coalesce(rc.bruto, 0))::numeric,
         0, s.numero::text, s.id
    from public.subcontratos s
    join public.subcontratistas x on x.id = s.subcontratista_id
    left join lateral (
      select sum(r.monto_bruto) as bruto
        from public.recibos_honorarios r
       where r.subcontrato_id = s.id and r.anulado_en is null) rc on true
   where s.tipo = 'MANO_OBRA' and s.estado = 'VIGENTE' and s.monto is not null
     and s.monto > coalesce(rc.bruto, 0)
     and (public.normalizar_codigo_interno(p_codigo) is null
          or public.normalizar_codigo_interno(s.codigo_interno) = public.normalizar_codigo_interno(p_codigo));
end;
$function$;
comment on function public.codigo_interno_lineas_subcontrato(text) is
  'Las líneas de los subcontratos de un código interno (o de todos) para el costeo, en su moneda. De Administración (tipo OTRO): cada recibo por honorarios vigente por su bruto, SUBCONTRATOS si Tesorería ya lo pagó y SUBCONTRATOS_POR_PAGAR si no. De mano de obra (tipo MANO_OBRA, RR. HH.): MANO_OBRA_SUBCONTRATADA y MANO_OBRA_SUBCONTRATADA_POR_PAGAR, igual, y MANO_OBRA_SUBCONTRATADA_POR_RECIBIR, lo pactado que todavía no tiene recibo mientras el subcontrato esté vigente (referencia: el subcontrato). Todas suman al costo. Sin los anulados. No pide permiso: la llaman codigo_interno_lineas, codigos_internos_subcontratos y codigos_internos_mano_obra_subcontratada (migración 20261210610000).';
revoke all on function public.codigo_interno_lineas_subcontrato(text) from public, anon, authenticated;

-- 2. Lo que suma al costo de cada código ---------------------------------------------------
CREATE OR REPLACE FUNCTION public.codigos_internos_costo_calculado(p_codigo text)
 RETURNS TABLE(codigo text, mano_obra numeric, recargo_extras numeric, gastos_mes_pen numeric, gastos_mes_usd numeric, caja_pen numeric, caja_usd numeric, egresos_caja integer, gastos_ot_pen numeric, gastos_ot_usd numeric, merma_pen numeric, merma_usd numeric, costo_pen numeric, usd_sin_cambio numeric, lineas_sin_cambio integer, usd_al_cambio numeric, usd_en_soles numeric, materiales_sin_precio integer, horas_sin_costo numeric, cotizaciones integer, moneda_venta text, precio_venta_pen numeric, precio_venta_usd numeric, venta_sin_igv_confirmado integer, venta_sin_cambio integer, precio_neto_pen numeric, margen_pen numeric, margen_pct numeric, presupuesto_pen numeric, presupuesto_fijado boolean, consumido_pct numeric, semaforo text, entregada_el date, cierre_id uuid, cerrado_en timestamp with time zone, cerrado_por text, costo_cerrado_pen numeric, margen_cerrado_pen numeric, margen_cerrado_pct numeric)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
declare
  -- La tasa del IGV en el Perú desde 2011, y la utilidad estándar de la hoja RESUMEN.
  c_igv constant numeric := 0.18;
  c_utilidad constant numeric := 0.15;
  v_codigo text := public.normalizar_codigo_interno(p_codigo);
begin
  return query
  with linea as (
    select k.*,
           k.fuente in ('MANO_OBRA', 'RECARGO_EXTRAS', 'MATERIALES', 'SERVICIOS', 'SUBCONTRATOS',
                        'SUBCONTRATOS_POR_PAGAR', 'MANO_OBRA_SUBCONTRATADA',
                        'MANO_OBRA_SUBCONTRATADA_POR_PAGAR', 'MANO_OBRA_SUBCONTRATADA_POR_RECIBIR', 'GASTOS_DEL_MES', 'CAJA', 'GASTOS_OT', 'MERMA') as suma,
           -- Lo que la línea en dólares pesa en soles; vacío si todavía no se puede pasar. La orden de
           -- servicio pesa el monto en soles que guarda; lo demás, el cambio del día de su fecha
           -- (20261126998800).
           case when k.moneda = 'USD' then public.soles_de_la_linea_del_costeo(k.fuente, k.referencia_id, k.fecha, k.monto) end as en_soles
      from public.codigo_interno_lineas(v_codigo, true) k
     where k.codigo is not null
  ), costo as (
    select l.codigo,
           coalesce(sum(l.monto) filter (where l.fuente = 'MANO_OBRA'), 0)::numeric as mano_obra,
           coalesce(sum(l.monto) filter (where l.fuente = 'RECARGO_EXTRAS'), 0)::numeric as recargo,
           coalesce(sum(l.monto) filter (where l.fuente = 'GASTOS_DEL_MES' and l.moneda = 'PEN'), 0)::numeric as gastos_pen,
           coalesce(sum(l.monto) filter (where l.fuente = 'GASTOS_DEL_MES' and l.moneda = 'USD'), 0)::numeric as gastos_usd,
           coalesce(sum(l.monto) filter (where l.fuente = 'CAJA' and l.moneda = 'PEN'), 0)::numeric as caja_pen,
           coalesce(sum(l.monto) filter (where l.fuente = 'CAJA' and l.moneda = 'USD'), 0)::numeric as caja_usd,
           count(*) filter (where l.fuente = 'CAJA')::integer as egresos_caja,
           coalesce(sum(l.monto) filter (where l.fuente = 'GASTOS_OT' and l.moneda = 'PEN'), 0)::numeric as gastos_ot_pen,
           coalesce(sum(l.monto) filter (where l.fuente = 'GASTOS_OT' and l.moneda = 'USD'), 0)::numeric as gastos_ot_usd,
           coalesce(sum(l.monto) filter (where l.fuente = 'MERMA' and l.moneda = 'PEN'), 0)::numeric as merma_pen,
           coalesce(sum(l.monto) filter (where l.fuente = 'MERMA' and l.moneda = 'USD'), 0)::numeric as merma_usd,
           coalesce(sum(case when l.moneda = 'PEN' then l.monto else l.en_soles end)
                      filter (where l.suma and (l.moneda = 'PEN' or l.en_soles is not null)), 0)::numeric as costo_pen,
           coalesce(sum(l.monto) filter (where l.suma and l.moneda = 'USD' and l.en_soles is null), 0)::numeric as usd_sin_cambio,
           count(*) filter (where l.suma and l.moneda = 'USD' and l.en_soles is null)::integer as sin_cambio,
           -- Los dólares que sí pasan a soles, y en cuánto: con eso las partes cuadran con el total.
           coalesce(sum(l.monto) filter (where l.suma and l.moneda = 'USD' and l.en_soles is not null), 0)::numeric as usd_al_cambio,
           coalesce(sum(l.en_soles) filter (where l.suma and l.moneda = 'USD' and l.en_soles is not null), 0)::numeric as usd_en_soles,
           count(*) filter (where l.fuente = 'MATERIALES_SIN_PRECIO')::integer as sin_precio,
           coalesce(sum(l.horas) filter (where l.fuente = 'MANO_OBRA_SIN_COSTO'), 0)::numeric as horas_sin_costo
      from linea l
     group by l.codigo
  ), cotizacion as (
    -- La cotización aprobada (o aprobada antes de una corrección) de las OT del
    -- código: a cada código vigente de la cotización, su parte del total.
    select x.codigo, c.moneda::text as moneda,
           public.parte_de_unidad(c.monto_venta::numeric, greatest(coalesce(c.cantidad_unidades, 1), 1), x.unidad) as monto,
           ig.incluye_igv, (coalesce(c.revisado_en, c.creado_en) at time zone 'America/Lima')::date as fecha
      from public.cotizaciones_pdf c
      -- El IGV confirmado para esta versión: una corrección sin confirmar no tiene precio.
      left join public.cotizaciones_pdf_igv ig on ig.cotizacion_id = c.id and ig.version = c.version
      -- Los códigos, de las OT mismas y no de `ordenes_de_cotizacion`: esa los
      -- tapa según quién mira (sección 6), y el costeo de un código es el mismo
      -- para todo puesto que lo pide, también el que Gerencia cierra.
      cross join lateral (
        select distinct on (public.normalizar_codigo_interno(u.codigo_interno))
               public.normalizar_codigo_interno(u.codigo_interno) as codigo, coalesce(o.numero_de_unidad, 1) as unidad
          from public.ordenes_trabajo o
          join public.unidades u on u.id = o.unidad_id
         where o.cotizacion_pdf_id = c.id
           and o.estado <> 'ANULADA'
           and public.normalizar_codigo_interno(u.codigo_interno) is not null
         order by public.normalizar_codigo_interno(u.codigo_interno), coalesce(o.numero_de_unidad, 1)
      ) x
     where c.estado::text <> 'ANULADA' and c.monto_venta is not null and public.cotizacion_fue_aprobada(c.id)
  ), venta_linea as (
    select v.*,
           case when v.incluye_igv then round(v.monto / (1 + c_igv), 2) when v.incluye_igv = false then v.monto end as neto,
           case when v.moneda = 'USD' then public.cambio_del_dia(v.fecha, 'COMPRA') end as cambio
      from cotizacion v
     where v.codigo is not null and (v_codigo is null or v.codigo = v_codigo)
  ), venta as (
    select v.codigo, count(*)::integer as cotizaciones,
           string_agg(distinct v.moneda, '+' order by v.moneda) as moneda,
           coalesce(sum(v.monto) filter (where v.moneda = 'PEN'), 0)::numeric as pen,
           coalesce(sum(v.monto) filter (where v.moneda = 'USD'), 0)::numeric as usd,
           count(*) filter (where v.incluye_igv is null)::integer as sin_igv,
           count(*) filter (where v.moneda = 'USD' and v.cambio is null)::integer as sin_cambio,
           -- Si falta saber el IGV o el cambio de alguna, el precio no se adivina.
           case when bool_and(v.neto is not null and (v.moneda = 'PEN' or v.cambio is not null))
                then sum(case when v.moneda = 'PEN' then v.neto else round(v.neto * v.cambio, 2) end) end as neto_pen
      from venta_linea v
     group by v.codigo
  ), fijado as (
    -- El presupuesto que Gerencia o Administración fijó a mano en la OT de la
    -- unidad manda sobre el de la hoja; con varias OT (una garantía), la suma.
    select public.normalizar_codigo_interno(u.codigo_interno) as codigo, sum(p.monto_pen)::numeric as monto
      from public.ot_presupuestos p
      join public.ordenes_trabajo o on o.id = p.orden_id
      join public.unidades u on u.id = o.unidad_id
     where p.monto_pen is not null and o.estado::text <> 'ANULADA'
       and public.normalizar_codigo_interno(u.codigo_interno) is not null
       and (v_codigo is null or public.normalizar_codigo_interno(u.codigo_interno) = v_codigo)
     group by 1
  ), entrega as (
    -- El acta de entrega más reciente de las OT del código (la registra el taller).
    -- La garantía y el mantenimiento de la unidad van por el número de su propia
    -- OT (20261120500000): su acta es la de ese trabajo, no la de la unidad.
    select public.normalizar_codigo_interno(u.codigo_interno) as codigo, max(e.fecha_entrega) as fecha
      from public.ot_entregas e
      join public.ordenes_trabajo o on o.id = e.orden_id
      join public.unidades u on u.id = o.unidad_id
     where o.estado::text <> 'ANULADA' and public.normalizar_codigo_interno(u.codigo_interno) is not null
       and o.tipo_trabajo not in ('GARANTIA', 'MANTENIMIENTO')
       and (v_codigo is null or public.normalizar_codigo_interno(u.codigo_interno) = v_codigo)
     group by 1
  ), cierre as (
    select z.* from public.codigo_interno_cierres z
     where z.reabierto_en is null and (v_codigo is null or z.codigo = v_codigo)
  ), codigos as (
    select k.codigo from costo k union select v.codigo from venta v union select z.codigo from cierre z
  )
  select c.codigo,
         coalesce(k.mano_obra, 0), coalesce(k.recargo, 0),
         coalesce(k.gastos_pen, 0), coalesce(k.gastos_usd, 0),
         coalesce(k.caja_pen, 0), coalesce(k.caja_usd, 0), coalesce(k.egresos_caja, 0),
         coalesce(k.gastos_ot_pen, 0), coalesce(k.gastos_ot_usd, 0), coalesce(k.merma_pen, 0), coalesce(k.merma_usd, 0),
         coalesce(k.costo_pen, 0), coalesce(k.usd_sin_cambio, 0), coalesce(k.sin_cambio, 0),
         coalesce(k.usd_al_cambio, 0), coalesce(k.usd_en_soles, 0),
         coalesce(k.sin_precio, 0), coalesce(k.horas_sin_costo, 0),
         coalesce(v.cotizaciones, 0), v.moneda, v.pen, v.usd,
         coalesce(v.sin_igv, 0), coalesce(v.sin_cambio, 0), v.neto_pen,
         -- Sin costo todavía el margen saldría 100 %: no hay margen hasta que algo cueste.
         case when v.neto_pen is not null and k.costo_pen > 0 then v.neto_pen - k.costo_pen end,
         case when v.neto_pen > 0 and k.costo_pen > 0 then round((v.neto_pen - k.costo_pen) / v.neto_pen * 100, 1) end,
         p.presupuesto, f.monto is not null,
         case when p.presupuesto > 0 then round(coalesce(k.costo_pen, 0) / p.presupuesto * 100, 1) end,
         -- Pasado el presupuesto, excedido; del 90 % en adelante, ajustado.
         case when p.presupuesto is null then null
              when coalesce(k.costo_pen, 0) > p.presupuesto then 'EXCEDIDO'
              when coalesce(k.costo_pen, 0) >= p.presupuesto * 0.9 then 'AJUSTADO'
              else 'EN_RANGO' end,
         en.fecha,
         z.id, z.cerrado_en, public.puesto_de(z.cerrado_por), z.costo_pen, z.margen_pen, z.margen_pct
    from codigos c
    left join costo k on k.codigo = c.codigo
    left join venta v on v.codigo = c.codigo
    left join cierre z on z.codigo = c.codigo
    left join fijado f on f.codigo = c.codigo
    left join entrega en on en.codigo = c.codigo
    cross join lateral (select coalesce(f.monto, round(v.neto_pen / (1 + c_utilidad), 2)) as presupuesto) p
   where c.codigo is not null
   order by 1;
end;
$function$;

-- 3. Lo que se congela al cerrar el costeo ---------------------------------------------------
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
  v_meses text;
begin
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
  if k.materiales_sin_precio > 0 then
    v_falta := v_falta || (k.materiales_sin_precio || case when k.materiales_sin_precio = 1 then ' salida del almacén sin precio (la valoriza Logística)'
                                                      else ' salidas del almacén sin precio (las valoriza Logística)' end);
  end if;
  if k.horas_sin_costo > 0 then
    v_falta := v_falta || (trim(to_char(k.horas_sin_costo, 'FM999990.##')) || ' h de personal sin costo mensual (lo pone RR. HH.)');
  end if;
  if k.lineas_sin_cambio > 0 then
    v_falta := v_falta || (k.lineas_sin_cambio || case when k.lineas_sin_cambio = 1 then ' línea en dólares sin tipo de cambio' else ' líneas en dólares sin tipo de cambio' end
                           || ' (lo registran Contabilidad o Administración)');
  end if;
  -- Con cotización aprobada, el cierre congela también el margen: sin el IGV
  -- confirmado o sin el cambio del día de la venta en dólares quedaría congelado
  -- sin margen, y nada empujaría después a reabrirlo.
  if k.cotizaciones > 0 and k.venta_sin_igv_confirmado > 0 then
    v_falta := v_falta || (case when k.venta_sin_igv_confirmado = 1 then 'confirmar si la cotización incluye IGV'
                                else 'confirmar si ' || k.venta_sin_igv_confirmado || ' cotizaciones incluyen IGV' end
                           || ' (Gerencia o Administración en el expediente de la OT, o Ventas al corregir la cotización)');
  end if;
  if k.cotizaciones > 0 and k.venta_sin_cambio > 0 then
    v_falta := v_falta || 'el tipo de cambio del día en que se aprobó la cotización en dólares (lo registran Contabilidad o Administración)'::text;
  end if;
  -- Los gastos del mes y el sueldo de la oficina se reparten por las horas de
  -- todo el mes (migración 20261020110000): cerrado a mitad de mes, la unidad se
  -- quedaría con una parte que el resto del mes todavía mueve.
  if exists (select 1 from public.horas_por_codigo_del_mes((now() at time zone 'America/Lima')::date) h where h.codigo = v_codigo) then
    v_falta := v_falta || ('que termine el mes ' || to_char(now() at time zone 'America/Lima', 'MM/YYYY')
                           || ': los gastos del mes y el sueldo de la oficina se reparten por las horas de todo el mes');
  end if;
  -- El sueldo de la oficina sale de los pagos que registra RR. HH. (migración
  -- 20261020120000): con días de la oficina sin pago en un mes en que la unidad
  -- trabajó, quedaría congelada sin esa parte.
  -- En una variable aparte: un select into sin filas dejaría v_falta en null y el cierre pasaría.
  select string_agg(to_char(m.periodo, 'MM/YYYY'), ', ' order by m.periodo) into v_meses
    from public.meses_sin_pagos_oficina(v_codigo) m;
  if v_meses is not null then
    v_falta := v_falta || ('registrar los pagos de la oficina de ' || v_meses
                           || ' (RR. HH.: los pagos, o la fecha de ingreso de quien entró después)');
  end if;
  -- El ajuste de la planilla de taller del mes entra al cerrarla (20261026210000).
  v_meses := null;
  select string_agg(to_char(m.periodo, 'MM/YYYY'), ', ' order by m.periodo) into v_meses
    from public.meses_sin_planilla_taller(v_codigo) m;
  if v_meses is not null then
    v_falta := v_falta || ('cerrar la planilla de taller de ' || v_meses
                           || ' (RR. HH., en Planillas: al cerrarla entra el ajuste de la mano de obra)');
  end if;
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

-- 4. El gasto operativo: lo que suma, su grupo y su área ---------------------------------------
CREATE OR REPLACE FUNCTION public.gasto_operativo_lineas_calculado(p_desde date, p_hasta date)
 RETURNS TABLE(fecha date, area_id uuid, fuente text, grupo text, concepto text, detalle text, cantidad numeric, unidad text, moneda text, monto numeric, soles numeric, suma boolean, sin_precio integer, documento text, referencia_id uuid, requerimiento_id uuid)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
-- plpgsql y no sql: la llaman la pantalla, de mil en mil filas, y el reporte
-- general (skill datos › Rendimiento).
#variable_conflict use_column
begin
  return query
  with k as (
    select k.*,
           -- Las mismas fuentes que suman al costo en `codigos_internos_costo_calculado`.
           k.fuente in ('MANO_OBRA', 'RECARGO_EXTRAS', 'MATERIALES', 'SERVICIOS', 'SUBCONTRATOS',
                        'SUBCONTRATOS_POR_PAGAR', 'MANO_OBRA_SUBCONTRATADA',
                        'MANO_OBRA_SUBCONTRATADA_POR_PAGAR', 'MANO_OBRA_SUBCONTRATADA_POR_RECIBIR', 'GASTOS_DEL_MES', 'CAJA', 'GASTOS_OT', 'MERMA') as suma
      from public.codigo_interno_lineas('PLANTA', true) k
     where k.fuente <> 'COMPRAS'
       and (p_desde is null or k.fecha >= p_desde)
       and (p_hasta is null or k.fecha <= p_hasta)
  )
  select k.fecha,
         case
           when k.fuente in ('MATERIALES', 'MATERIALES_SIN_PRECIO') then
             (select rq.area_id
                from public.movimientos_materiales m
                join public.requerimiento_lineas rl on rl.id = m.requerimiento_linea_id
                join public.requerimientos rq on rq.id = rl.requerimiento_id
               where m.id = k.referencia_id and rq.para_el_area)
           when k.fuente in ('MANO_OBRA', 'MANO_OBRA_SIN_COSTO') then
             (select r.area_id from public.reportes_diarios r where r.id = k.referencia_id)
           when k.fuente in ('SERVICIOS', 'SERVICIOS_POR_APROBAR') then
             (select s.area_id from public.ordenes_servicio s where s.id = k.referencia_id)
           when k.fuente in ('SUBCONTRATOS', 'SUBCONTRATOS_POR_PAGAR') then
             (select s.area_id from public.recibos_honorarios r join public.subcontratos s on s.id = r.subcontrato_id
               where r.id = k.referencia_id)
           -- La del subcontrato: el recibo lleva el id del recibo; lo pactado sin recibo, el del subcontrato.
           when k.fuente in ('MANO_OBRA_SUBCONTRATADA', 'MANO_OBRA_SUBCONTRATADA_POR_PAGAR') then
             (select s.area_id from public.recibos_honorarios r join public.subcontratos s on s.id = r.subcontrato_id
               where r.id = k.referencia_id)
           when k.fuente = 'MANO_OBRA_SUBCONTRATADA_POR_RECIBIR' then
             (select s.area_id from public.subcontratos s where s.id = k.referencia_id)
         end,
         k.fuente,
         case
           when k.fuente in ('MATERIALES', 'MATERIALES_SIN_PRECIO', 'MERMA') then 'MATERIALES'
           when k.fuente in ('MANO_OBRA', 'MANO_OBRA_SIN_COSTO', 'RECARGO_EXTRAS') then 'MANO_OBRA'
           when k.fuente in ('SERVICIOS', 'SERVICIOS_POR_APROBAR') then 'SERVICIOS'
           when k.fuente in ('SUBCONTRATOS', 'SUBCONTRATOS_POR_PAGAR') then 'SUBCONTRATOS'
           when k.fuente in ('MANO_OBRA_SUBCONTRATADA', 'MANO_OBRA_SUBCONTRATADA_POR_PAGAR', 'MANO_OBRA_SUBCONTRATADA_POR_RECIBIR') then 'MANO_OBRA_SUBCONTRATADA'
           when k.fuente = 'CAJA' then 'CAJA'
           else 'OTROS'
         end,
         k.concepto, k.detalle, k.cantidad, k.unidad, k.moneda, k.monto,
         -- En soles como lo pesa el costo: la OS con su monto en soles, lo demás al
         -- cambio de su día. Vacío si todavía no se puede pasar, o si no suma.
         case when not k.suma or k.monto is null then null
              when k.moneda = 'PEN' then k.monto
              when k.moneda = 'USD' then public.soles_de_la_linea_del_costeo(k.fuente, k.referencia_id, k.fecha, k.monto)
         end,
         k.suma, k.sin_precio, k.documento, k.referencia_id,
         -- El RQ de lo salido del almacén, para abrirlo desde la pantalla.
         case when k.fuente in ('MATERIALES', 'MATERIALES_SIN_PRECIO') then
           (select rl.requerimiento_id from public.movimientos_materiales m
              join public.requerimiento_lineas rl on rl.id = m.requerimiento_linea_id
             where m.id = k.referencia_id)
         end
    from k;
end $function$;

-- 5. Los resultados de Metal Work: lo que suma y su grupo ------------------------------------
CREATE OR REPLACE FUNCTION public.resultados_metal_work(p_desde date, p_hasta date)
 RETURNS TABLE(tipo text, clave text, nombre text, cliente text, facturas integer, facturado_soles numeric, facturado_usd_sin_cambio numeric, facturas_sin_cambio integer, parte_del_costo numeric, costo_del_codigo numeric, costo_cerrado boolean, sin_precio_de_venta boolean, costo_incompleto integer, soles numeric, ganancia numeric, lineas integer, lineas_sin_cambio integer, pendientes integer)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER ROWS 100
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
begin
  if not (public.usuario_actual() is null or public.es_admin() or public.tiene_permiso('resultados.ver')) then
    raise exception 'No tienes permiso para ver los resultados de Metal Work.' using errcode = 'insufficient_privilege';
  end if;
  if p_desde is null or p_hasta is null then
    raise exception 'Elige el día, el mes o el año del reporte.';
  end if;
  if p_hasta < p_desde then
    raise exception 'El periodo termina antes de empezar: revisa las fechas.';
  end if;
  if p_hasta - p_desde > 366 then
    raise exception 'El reporte llega hasta un año a la vez: elige un año, un mes o un día.';
  end if;

  return query
  with fx as (
    select * from public.resultados_facturas_calculado(p_hasta)
  ), del_periodo as (
    select f.codigo,
           string_agg(distinct f.cliente, ' · ') as cliente,
           -- De qué cotización y unidad: «3568-2026 · unidad 1 de 2».
           string_agg(distinct coalesce(f.cotizacion, 'Sin cotización')
                               || case when f.unidades > 1 and f.unidad is not null then ' · unidad ' || f.unidad || ' de ' || f.unidades else '' end,
                      ' · ') as unidad,
           count(distinct f.factura_id)::integer as facturas,
           coalesce(sum(f.soles), 0)::numeric as soles,
           coalesce(sum(f.sin_igv) filter (where f.soles is null), 0)::numeric as usd_sin_cambio,
           -- Sin cambio: no se puede pasar a soles, o no se puede medir contra la cotización.
           count(distinct f.factura_id) filter (where f.soles is null or f.sin_medida)::integer as sin_cambio,
           sum(f.parte_del_costo)::numeric as parte,
           bool_or(f.sin_precio_de_venta) as sin_precio
      from fx f
     where f.fecha between p_desde and p_hasta
     group by f.codigo
  ), costo as (
    select k.codigo,
           -- Cerrado, el costo que Gerencia congeló; abierto, el de hoy.
           case when k.cierre_id is not null then k.costo_cerrado_pen else k.costo_pen end as costo,
           k.cierre_id is not null as cerrado,
           case when k.cierre_id is not null then 0
                else k.materiales_sin_precio + k.lineas_sin_cambio + case when k.horas_sin_costo > 0 then 1 else 0 end end as incompleto
      from public.codigos_internos_costo_calculado(null) k
     where k.codigo in (select d.codigo from del_periodo d)
  ), codigos as (
    select d.*, coalesce(k.costo, 0) as costo, coalesce(k.cerrado, false) as cerrado, coalesce(k.incompleto, 0) as incompleto,
           round(coalesce(k.costo, 0) * d.parte, 2) as costo_del_periodo
      from del_periodo d
      left join costo k on k.codigo = d.codigo
  ), operativo as (
    select g.area_id, coalesce(sum(g.soles) filter (where g.suma), 0)::numeric as soles,
           count(*) filter (where g.suma)::integer as lineas,
           count(*) filter (where g.suma and g.soles is null and g.monto is not null)::integer as sin_cambio,
           count(*) filter (where g.fuente in ('MATERIALES_SIN_PRECIO', 'MANO_OBRA_SIN_COSTO', 'SERVICIOS_POR_APROBAR'))::integer as pendientes
      from public.gasto_operativo_lineas_calculado(p_desde, p_hasta) g
     group by g.area_id
    having count(*) filter (where g.suma) > 0
        or count(*) filter (where g.fuente in ('MATERIALES_SIN_PRECIO', 'MANO_OBRA_SIN_COSTO', 'SERVICIOS_POR_APROBAR')) > 0
  ), lineas_de as (
    -- Lo cargado a OFICINA y a TODOS LOS ACTIVOS, con la regla de qué suma del costeo
    -- (`codigos_internos_costo_calculado`) y lo comprado fuera. Lo que todavía no
    -- suma (sin precio, sin costo, por aprobar) se trae solo para contarlo.
    select c.codigo, k.fuente, k.moneda, k.monto, k.referencia_id, k.fecha,
           k.fuente in ('MATERIALES_SIN_PRECIO', 'MANO_OBRA_SIN_COSTO', 'SERVICIOS_POR_APROBAR') as pendiente,
           case
             when k.fuente in ('MATERIALES', 'MATERIALES_SIN_PRECIO', 'MERMA') then 'MATERIALES'
             when k.fuente in ('MANO_OBRA', 'MANO_OBRA_SIN_COSTO', 'RECARGO_EXTRAS') then 'MANO_OBRA'
             when k.fuente in ('SERVICIOS', 'SERVICIOS_POR_APROBAR') then 'SERVICIOS'
             when k.fuente in ('SUBCONTRATOS', 'SUBCONTRATOS_POR_PAGAR') then 'SUBCONTRATOS'
           when k.fuente in ('MANO_OBRA_SUBCONTRATADA', 'MANO_OBRA_SUBCONTRATADA_POR_PAGAR', 'MANO_OBRA_SUBCONTRATADA_POR_RECIBIR') then 'MANO_OBRA_SUBCONTRATADA'
             when k.fuente = 'CAJA' then 'CAJA'
             when k.fuente = 'GASTOS_DEL_MES' then 'GASTOS_DEL_MES'
             else 'OTROS'
           end as grupo
      from unnest(array['OFICINA', 'TODOS LOS ACTIVOS']) as c(codigo)
      cross join lateral public.codigo_interno_lineas(c.codigo, true) k
     where k.fecha between p_desde and p_hasta
       and (k.fuente in ('MATERIALES_SIN_PRECIO', 'MANO_OBRA_SIN_COSTO', 'SERVICIOS_POR_APROBAR')
            or (k.fuente in ('MANO_OBRA', 'RECARGO_EXTRAS', 'MATERIALES', 'SERVICIOS', 'SUBCONTRATOS',
                             'SUBCONTRATOS_POR_PAGAR', 'MANO_OBRA_SUBCONTRATADA',
                        'MANO_OBRA_SUBCONTRATADA_POR_PAGAR', 'MANO_OBRA_SUBCONTRATADA_POR_RECIBIR', 'GASTOS_DEL_MES', 'CAJA', 'GASTOS_OT', 'MERMA')
                and k.monto is not null))
  ), en_soles as (
    select l.*,
           case when l.pendiente then null
                when l.moneda = 'PEN' then l.monto
                when l.moneda = 'USD' then public.soles_de_la_linea_del_costeo(l.fuente, l.referencia_id, l.fecha, l.monto) end as soles
      from lineas_de l
  ), gasto_sin_horas as (
    -- Un gasto del mes POR HORAS de un mes en que ninguna unidad tiene horas: no
    -- lo lleva nadie todavía. Con el día en que se registró, como su línea del costeo.
    select g.monto, g.moneda::text as moneda, g.periodo, (g.creado_en at time zone 'America/Lima')::date as fecha
      from public.gastos_generales_mes g
     where g.estado = 'ACTIVO' and g.reparto = 'HORAS'
       and (g.creado_en at time zone 'America/Lima')::date between p_desde and p_hasta
       and not exists (select 1 from public.horas_por_codigo_del_mes(g.periodo) h)
  ), oficina_sin_horas as (
    -- El sueldo de la oficina de cada mes del periodo en que ninguna unidad tiene
    -- horas, con la fecha de su línea (el 1 del mes). Mes por mes: con `null`,
    -- `sueldos_oficina_del_mes` solo da los meses que sí tienen horas.
    select o.monto, o.periodo
      -- Hasta el mes de hoy: un pago adelantado no resta un mes que todavía no empieza.
      from generate_series(date_trunc('month', p_desde)::date,
                           least(p_hasta, (now() at time zone 'America/Lima')::date), interval '1 month') as m(mes)
      cross join lateral public.sueldos_oficina_del_mes(m.mes::date) o
     where o.monto > 0 and o.periodo between p_desde and p_hasta
       and not exists (select 1 from public.horas_por_codigo_del_mes(o.periodo) h)
  ), gasto_antiguo as (
    -- Los gastos del mes registrados antes con tasa o en partes iguales (ya no se
    -- registran así): se reparten entre los códigos que trabajaron ese mes, y en un
    -- mes en que ninguno trabajó no los lleva nadie (DKS, 2026-11-28, 20261128140000).
    select g.id, g.monto, g.moneda::text as moneda, g.periodo, (g.creado_en at time zone 'America/Lima')::date as fecha
      from public.gastos_generales_mes g
     where g.estado = 'ACTIVO' and g.reparto <> 'HORAS'
       and (g.creado_en at time zone 'America/Lima')::date between p_desde and p_hasta
  ), lineas_de_gastos_antiguos as materialized (
    -- Los que el costeo repartió a algún código (OFICINA también: eso ya lo resta
    -- el gasto de oficina). El costeo entero se arma una sola vez y solo si hay
    -- alguno de esos gastos en el periodo (hoy no hay ninguno).
    select distinct k.referencia_id
      from public.codigo_interno_lineas(null, true) k
     where k.fuente = 'GASTOS_DEL_MES' and exists (select 1 from gasto_antiguo)
  ), gasto_antiguo_sin_repartir as (
    -- Sin ninguna línea: ningún código trabajó ese mes y el gasto no lo lleva
    -- nadie. Se resta entero, también el de tasa (la tasa es la parte de cada
    -- código, y no hubo ninguno).
    select g.monto, g.moneda, g.periodo, g.fecha
      from gasto_antiguo g
     where not exists (select 1 from lineas_de_gastos_antiguos k where k.referencia_id = g.id)
  ), planilla_sin_horas as (
    -- El ajuste de la planilla de taller de quien no cargó horas propias (o no
    -- tiene ficha), en un mes en que ninguna unidad tiene horas: se reparte por
    -- las horas de todos, y ese mes no hay ninguna (DKS, 2026-11-28). Con la fecha
    -- de su línea del costeo, el 1 del mes.
    select a.ajuste, a.periodo
      from public.planilla_al_costo(null) a
     where a.como in ('SIN_FICHA', 'SIN_HORAS') and a.ajuste <> 0 and not a.mes_con_horas
       and a.periodo between p_desde and p_hasta
  ), gasto_del_mes_sin_repartir as (
    select g.monto, g.moneda, g.periodo, g.fecha from gasto_sin_horas g
    union all
    select g.monto, g.moneda, g.periodo, g.fecha from gasto_antiguo_sin_repartir g
  )
  select 'CODIGO'::text, c.codigo, c.unidad, c.cliente, c.facturas,
         c.soles, c.usd_sin_cambio, c.sin_cambio,
         round(c.parte, 4), c.costo, c.cerrado, c.sin_precio, c.incompleto,
         c.costo_del_periodo,
         -- Con una factura sin cambio no se sabe el ingreso: la ganancia no se adivina.
         case when c.sin_cambio = 0 then c.soles - c.costo_del_periodo end,
         null::integer, null::integer, null::integer
    from codigos c
  union all
  select 'GASTO_OPERATIVO', o.area_id::text, coalesce(a.nombre, 'Planta, sin área')::text, null, null,
         null, null, null, null, null, null, null, null,
         o.soles, null, o.lineas, o.sin_cambio, o.pendientes
    from operativo o
    left join public.areas a on a.id = o.area_id
  union all
  select 'OFICINA', s.grupo, null, null, null, null, null, null, null, null, null, null, null,
         coalesce(sum(s.soles), 0), null, count(*) filter (where not s.pendiente)::integer,
         count(*) filter (where not s.pendiente and s.soles is null)::integer,
         count(*) filter (where s.pendiente)::integer
    from en_soles s
   where s.codigo = 'OFICINA'
   group by s.grupo
  union all
  select 'SIN_REPARTIR', 'TODOS_LOS_ACTIVOS', null, null, null, null, null, null, null, null, null, null, null,
         coalesce(sum(s.soles), 0), null, count(*) filter (where not s.pendiente)::integer,
         count(*) filter (where not s.pendiente and s.soles is null)::integer,
         count(*) filter (where s.pendiente)::integer
    from en_soles s
   where s.codigo = 'TODOS LOS ACTIVOS'
  having count(*) > 0
  union all
  select 'SIN_REPARTIR', 'GASTOS_DEL_MES', string_agg(distinct to_char(g.periodo, 'YYYY-MM'), ','), null, null,
         null, null, null, null, null, null, null, null,
         coalesce(sum(case when g.moneda = 'PEN' then g.monto
                           else round(g.monto * public.cambio_del_dia(g.fecha, 'VENTA'), 2) end), 0),
         null, count(*)::integer,
         count(*) filter (where g.moneda <> 'PEN' and public.cambio_del_dia(g.fecha, 'VENTA') is null)::integer, 0
    from gasto_del_mes_sin_repartir g
  having count(*) > 0
  union all
  select 'SIN_REPARTIR', 'SUELDOS_OFICINA', string_agg(distinct to_char(o.periodo, 'YYYY-MM'), ','), null, null,
         null, null, null, null, null, null, null, null,
         coalesce(sum(o.monto), 0), null, count(*)::integer, 0, 0
    from oficina_sin_horas o
  having count(*) > 0
  union all
  select 'SIN_REPARTIR', 'PLANILLA_TALLER', string_agg(distinct to_char(p.periodo, 'YYYY-MM'), ','), null, null,
         null, null, null, null, null, null, null, null,
         coalesce(round(sum(p.ajuste), 2), 0), null, count(*)::integer, 0, 0
    from planilla_sin_horas p
  having count(*) > 0
  order by 1, 2;
end $function$;

-- 6. Los subcontratos de Administración de cada código, para la lista ----------------------------
CREATE OR REPLACE FUNCTION public.codigos_internos_subcontratos()
 RETURNS TABLE(codigo text, recibos integer, subcontratos_pen numeric, subcontratos_usd numeric, por_pagar integer, por_pagar_pen numeric, por_pagar_usd numeric)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
begin
  perform public.exigir_permiso('codigos_internos.ver');
  return query
  select k.codigo,
         count(*)::integer,
         coalesce(sum(k.monto) filter (where k.moneda = 'PEN'), 0)::numeric,
         coalesce(sum(k.monto) filter (where k.moneda = 'USD'), 0)::numeric,
         count(*) filter (where k.fuente = 'SUBCONTRATOS_POR_PAGAR')::integer,
         coalesce(sum(k.monto) filter (where k.fuente = 'SUBCONTRATOS_POR_PAGAR' and k.moneda = 'PEN'), 0)::numeric,
         coalesce(sum(k.monto) filter (where k.fuente = 'SUBCONTRATOS_POR_PAGAR' and k.moneda = 'USD'), 0)::numeric
    from public.codigo_interno_lineas_subcontrato(null) k
   where k.codigo is not null
     -- Solo los de Administración: la mano de obra subcontratada va en codigos_internos_mano_obra_subcontratada.
     and k.fuente in ('SUBCONTRATOS', 'SUBCONTRATOS_POR_PAGAR')
   group by k.codigo
   order by 1;
end;
$function$;

comment on function public.codigos_internos_subcontratos() is
  'Los recibos por honorarios de los subcontratos de Administración (tipo OTRO) de cada código: cuántos, su bruto en soles y en dólares, y cuántos y cuánto esperan el pago de Tesorería. La mano de obra subcontratada va en codigos_internos_mano_obra_subcontratada (migración 20261210610000). Exige codigos_internos.ver.';

-- 7. La mano de obra subcontratada de cada código, para la lista ---------------------------------
create or replace function public.codigos_internos_mano_obra_subcontratada()
returns table (codigo text, subcontratos integer, recibos integer,
               pen numeric, usd numeric,
               pagado_pen numeric, pagado_usd numeric,
               por_pagar integer, por_pagar_pen numeric, por_pagar_usd numeric,
               por_recibir integer, por_recibir_pen numeric, por_recibir_usd numeric)
language plpgsql stable security definer set search_path to 'public' as $function$
#variable_conflict use_column
begin
  perform public.exigir_permiso('codigos_internos.ver');
  return query
  with k as (
    select k.* from public.codigo_interno_lineas_subcontrato(null) k
     where k.codigo is not null
       and k.fuente in ('MANO_OBRA_SUBCONTRATADA', 'MANO_OBRA_SUBCONTRATADA_POR_PAGAR', 'MANO_OBRA_SUBCONTRATADA_POR_RECIBIR')
  ), cuantos as (
    -- Los subcontratos de mano de obra no anulados del código, tengan o no costo todavía.
    select public.normalizar_codigo_interno(s.codigo_interno) as codigo, count(*)::integer as n
      from public.subcontratos s
     where s.tipo = 'MANO_OBRA' and s.estado <> 'ANULADO'
     group by 1
  )
  select k.codigo,
         coalesce(max(c.n), 0)::integer,
         count(*) filter (where k.fuente <> 'MANO_OBRA_SUBCONTRATADA_POR_RECIBIR')::integer,
         coalesce(sum(k.monto) filter (where k.moneda = 'PEN'), 0)::numeric,
         coalesce(sum(k.monto) filter (where k.moneda = 'USD'), 0)::numeric,
         coalesce(sum(k.monto) filter (where k.fuente = 'MANO_OBRA_SUBCONTRATADA' and k.moneda = 'PEN'), 0)::numeric,
         coalesce(sum(k.monto) filter (where k.fuente = 'MANO_OBRA_SUBCONTRATADA' and k.moneda = 'USD'), 0)::numeric,
         count(*) filter (where k.fuente = 'MANO_OBRA_SUBCONTRATADA_POR_PAGAR')::integer,
         coalesce(sum(k.monto) filter (where k.fuente = 'MANO_OBRA_SUBCONTRATADA_POR_PAGAR' and k.moneda = 'PEN'), 0)::numeric,
         coalesce(sum(k.monto) filter (where k.fuente = 'MANO_OBRA_SUBCONTRATADA_POR_PAGAR' and k.moneda = 'USD'), 0)::numeric,
         count(*) filter (where k.fuente = 'MANO_OBRA_SUBCONTRATADA_POR_RECIBIR')::integer,
         coalesce(sum(k.monto) filter (where k.fuente = 'MANO_OBRA_SUBCONTRATADA_POR_RECIBIR' and k.moneda = 'PEN'), 0)::numeric,
         coalesce(sum(k.monto) filter (where k.fuente = 'MANO_OBRA_SUBCONTRATADA_POR_RECIBIR' and k.moneda = 'USD'), 0)::numeric
    from k
    left join cuantos c on c.codigo = k.codigo
   group by k.codigo
   order by 1;
end;
$function$;
comment on function public.codigos_internos_mano_obra_subcontratada() is
  'La mano de obra subcontratada (subcontratos de tipo MANO_OBRA, RR. HH.) de cada código: cuántos subcontratos, cuántos recibos, lo que suma al costo en soles y en dólares, y de eso lo pagado, lo que tiene recibo por pagar y lo pactado que todavía no tiene recibo. Las mismas líneas que el costeo del código (codigo_interno_lineas_subcontrato). Exige codigos_internos.ver (migración 20261210610000).';
revoke all on function public.codigos_internos_mano_obra_subcontratada() from public, anon;
grant execute on function public.codigos_internos_mano_obra_subcontratada() to authenticated;

-- 8. La lista de Códigos internos la trae en la misma lectura --------------------------------
create or replace function public.codigos_internos_lista()
returns jsonb
language sql stable set search_path to 'public' as $function$
  select jsonb_build_object(
    'resumen', (select coalesce(jsonb_agg(to_jsonb(r) order by r.ultima_actividad desc nulls last, r.codigo), '[]'::jsonb)
                  from public.codigos_internos_resumen() r),
    'servicios', (select coalesce(jsonb_agg(to_jsonb(s) order by s.codigo), '[]'::jsonb)
                    from public.codigos_internos_servicios() s),
    'subcontratos', (select coalesce(jsonb_agg(to_jsonb(s) order by s.codigo), '[]'::jsonb)
                       from public.codigos_internos_subcontratos() s),
    'mano_obra_subcontratada', (select coalesce(jsonb_agg(to_jsonb(m) order by m.codigo), '[]'::jsonb)
                                  from public.codigos_internos_mano_obra_subcontratada() m),
    'costo', (select coalesce(jsonb_agg(to_jsonb(k) order by k.codigo), '[]'::jsonb)
                from public.codigos_internos_costo() k),
    'avance', (select coalesce(jsonb_agg(to_jsonb(a) order by a.codigo), '[]'::jsonb)
                 from public.codigos_internos_avance() a),
    'diseno', (select coalesce(jsonb_agg(to_jsonb(d) order by d.ultimo_cambio desc nulls last, d.codigo), '[]'::jsonb)
                 from public.codigos_internos_de_diseno() d)
  )
$function$;

-- 9. Lo que dice el costeo de cada código -----------------------------------------------------
comment on function public.codigo_interno_costeo(text) is
  'Las líneas del costeo de un código interno (o de todos): mano de obra con y sin costo, materiales con y sin precio, compras (no van al total), órdenes de servicio, recibos por honorarios de los subcontratos de Administración y la mano de obra subcontratada (recibos y lo pactado sin recibo, migración 20261210610000). Exige codigos_internos.ver.';
