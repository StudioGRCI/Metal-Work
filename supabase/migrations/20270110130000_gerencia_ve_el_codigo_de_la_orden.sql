-- Gerencia ve, y aprueba, el código interno de la orden de compra.
--
-- La OC directa lleva el código de la unidad para la que es (o PLANTA, OFICINA),
-- y a ese código va su gasto. La tarjeta de Aprobación de compras no lo decía:
-- «Para el almacén», fuera para la unidad que fuera. Y mientras esperaba,
-- Logística podía pasarla a otra unidad con «Corregir» sin que Gerencia, que ya
-- tenía la tarjeta abierta, se enterara al aprobar.
--
-- La pantalla lo muestra ahora y lo manda con lo demás que se vio (`codigo`), y
-- la base lo compara, como ya hacía con el de los requerimientos (`codigos`) y
-- con el de la orden de servicio (migración 20270110100000).
--
-- - La OC que compra insumos de requerimientos no lo manda: el suyo se corrige
--   en cada requerimiento, y va en `codigos`. La de antes del 2026-10-16 sí,
--   porque enlaza el requerimiento sin decir qué insumo cubre cada línea, y el
--   que vale para el gasto es el de la orden.
-- - La pantalla que no lo manda (una pestaña abierta desde antes) decide como
--   hasta ahora: lo que no llega no se compara.
--
-- Es la misma función de la 20270110100000 con ese bloque; nada más cambia. Va después
-- de ella, y ella no se repite después de esta: la dejaría sin el bloque, sin avisar.

-- Antes de reemplazarla se mira que sea la que el repositorio conoce (la de antes o la
-- de después de este cambio), para no pisar un arreglo hecho a mano en la base.
do $$
declare
  huella text := (select md5(replace(p.prosrc, E'\r', '')) from pg_proc p
                   where p.oid = to_regprocedure('public.que_cambio_en_la_compra(uuid, jsonb)'));
begin
  if huella is null then
    raise exception 'Falta la función que_cambio_en_la_compra: primero va la migración 20270110100000.';
  end if;
  if huella not in ('ad3c41b88c81e8030b6424eb3567846b', 'b6b7c19dded9d58585c0ded2d3c0bc0b') then
    raise exception 'La función que_cambio_en_la_compra no es la que conoce el repositorio (se cambió a mano): no se reemplaza. Avisa antes de seguir.';
  end if;
end $$;

create or replace function public.que_cambio_en_la_compra(p_compra uuid, p_visto jsonb)
returns text
language plpgsql
stable
set search_path to 'public'
as $$
declare
  v_oc     public.ordenes_compra_materiales%rowtype;
  v_monto  numeric;
  v_fecha  date;
  v_lineas jsonb;
  v_vistas jsonb;
  v_mismas boolean := false;
  v_ahora  text;
  v_nuevos integer;
  v_vieron text;
  v_codigo text;
  v_cambio text[] := array[]::text[];
begin
  select * into v_oc from public.ordenes_compra_materiales where id = p_compra;
  select m.subtotal into v_monto from public.montos_de_compras(array[p_compra]) m;

  if p_visto ? 'lineas' then
    -- Cada línea: el código del material, la cantidad, el precio sin IGV, el precio con IGV, el nombre y la unidad.
    select coalesce(jsonb_agg(x.l order by x.l), '[]'::jsonb) into v_lineas
      from (select jsonb_build_array(coalesce(m.codigo, ''), d.cantidad::float8, d.precio_unitario::float8, d.precio_con_igv::float8,
                                     coalesce(m.descripcion, ''), coalesce(um.codigo, '')) as l
              from public.orden_compra_material_detalles d
              left join public.requerimiento_material_detalles rd on rd.id = d.requerimiento_detalle_id
              left join public.ot_materiales om on om.id = rd.ot_material_id
              left join public.materiales m on m.id = coalesce(d.material_id, om.material_id)
              left join public.unidades_medida um on um.id = m.unidad_medida_id
             where d.orden_compra_id = p_compra) x;
    select coalesce(jsonb_agg(x.l order by x.l), '[]'::jsonb) into v_vistas
      from (select jsonb_build_array(coalesce(e->>0, ''), (e->>1)::float8, (e->>2)::float8, (e->>3)::float8,
                                     coalesce(e->>4, ''), coalesce(e->>5, '')) as l
              from jsonb_array_elements(p_visto->'lineas') e) x;
    -- Solo las cantidades y los precios, que hacen la cuenta: el código, el nombre y la unidad no la mueven.
    v_mismas := (select jsonb_agg(l - 5 - 4 - 0 order by l - 5 - 4 - 0) from jsonb_array_elements(v_lineas) l)
                is not distinct from (select jsonb_agg(l - 5 - 4 - 0 order by l - 5 - 4 - 0) from jsonb_array_elements(v_vistas) l);
  end if;

  -- Con las mismas líneas y la misma moneda, el monto es el mismo aunque la pantalla
  -- lo haya sumado con otro redondeo: un céntimo de la cuenta no traba la orden.
  if p_visto->>'moneda' is distinct from v_oc.moneda
     or (not v_mismas and (p_visto->>'monto')::numeric is distinct from v_monto) then
    v_cambio := v_cambio || format('el monto sin IGV pasó de %s a %s',
      public.subcontrato_monto_en_texto((p_visto->>'monto')::numeric, p_visto->>'moneda'),
      public.subcontrato_monto_en_texto(v_monto, v_oc.moneda));
  elsif p_visto ? 'lineas' and v_lineas <> v_vistas then
    -- El material nuevo que Almacén revisa cambia de código, de nombre o de unidad. Si todos los
    -- insumos son los que se vieron, lo que cambió es cuánto va de cada uno.
    select count(*), string_agg(format('«%s» (%s, código %s)', x.i->>1, x.i->>2, x.i->>0), ', ' order by x.i->>1, x.i->>0)
      into v_nuevos, v_ahora
      from (select l - 3 - 2 - 1 as i from jsonb_array_elements(v_lineas) l
            except select l - 3 - 2 - 1 from jsonb_array_elements(v_vistas) l) x;
    v_cambio := v_cambio || case
      when not v_mismas or v_nuevos = 0 then 'cambiaron sus insumos, sus cantidades o sus precios, por el mismo monto'
      when v_nuevos = 1 then 'cambió un insumo, que ahora dice ' || v_ahora
      else format('cambiaron %s insumos, que ahora dicen %s', v_nuevos, v_ahora)
    end;
  end if;

  if p_visto ? 'con_factura' and (p_visto->>'con_factura')::boolean is distinct from v_oc.con_factura then
    v_cambio := v_cambio || case when v_oc.con_factura then 'ahora va con factura' else 'ahora va con boleta' end;
  end if;

  if p_visto ? 'condicion' and (p_visto->>'condicion' is distinct from v_oc.condicion_pago
                                or (p_visto->>'dias')::integer is distinct from v_oc.dias_credito) then
    v_cambio := v_cambio || format('el pago pasó de %s a %s',
      case when p_visto->>'condicion' = 'CREDITO' then 'crédito a ' || (p_visto->>'dias') || ' días' else 'contado' end,
      case when v_oc.condicion_pago = 'CREDITO' then 'crédito a ' || v_oc.dias_credito || ' días' else 'contado' end);
  end if;

  -- Para qué unidades es: el código interno de cada requerimiento que compra.
  if p_visto ? 'codigos' then
    select string_agg(x.c, ', ' order by x.c) into v_vieron
      from (select distinct btrim(e) as c from jsonb_array_elements_text(p_visto->'codigos') e) x where x.c <> '';
    select string_agg(x.c, ', ' order by x.c) into v_codigo
      from (select distinct btrim(r.codigo_interno) as c
              from public.requerimiento_lineas l
              join public.requerimientos r on r.id = l.requerimiento_id
             where l.orden_compra_id = p_compra) x where x.c <> '';
    if v_vieron is distinct from v_codigo then
      v_cambio := v_cambio || format('el código interno pasó de %s a %s', coalesce(v_vieron, 'ninguno'), coalesce(v_codigo, 'ninguno'));
    end if;
  end if;

  -- El de la orden misma, que Logística o el área corrigen en ella: la directa, la de un
  -- área, la de una OT y la de antes del 2026-10-16. «» es que se vio sin código.
  if p_visto ? 'codigo' and btrim(coalesce(p_visto->>'codigo', '')) is distinct from btrim(coalesce(v_oc.codigo_interno, '')) then
    v_cambio := v_cambio || format('el código interno pasó de %s a %s',
      coalesce(nullif(btrim(p_visto->>'codigo'), ''), 'ninguno'), coalesce(nullif(btrim(v_oc.codigo_interno), ''), 'ninguno'));
  end if;

  if p_visto ? 'fecha' then
    v_fecha := public.fecha_prometida_de_compra(p_compra, null);
    if (p_visto->>'fecha')::date is distinct from v_fecha then
      v_cambio := v_cambio || format('la entrega pasó %s %s',
        coalesce('del ' || to_char((p_visto->>'fecha')::date, 'DD/MM/YYYY'), 'de no tener fecha'),
        coalesce('al ' || to_char(v_fecha, 'DD/MM/YYYY'), 'a no tenerla'));
    end if;
  end if;
  return nullif(array_to_string(v_cambio, '; '), '');
end;
$$;

comment on function public.que_cambio_en_la_compra(uuid, jsonb) is
  'Qué cambió en una orden de compra desde lo que la pantalla de aprobación mostró (`p_visto`: monto, moneda, lineas, con_factura, condicion, dias, codigos —los de sus requerimientos—, codigo —el de la orden misma— y fecha; lo que no llega no se compara). Vacío si es la misma. Interna: la llama decidir_compra_segun_lo_visto.';

revoke all on function public.que_cambio_en_la_compra(uuid, jsonb) from public, anon, authenticated;
