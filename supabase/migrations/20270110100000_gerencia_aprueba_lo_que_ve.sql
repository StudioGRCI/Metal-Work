-- Gerencia aprueba lo que tiene en la pantalla, no lo que cambió mientras miraba.
--
-- Una orden de compra que espera la aprobación todavía se corrige: Logística
-- cambia un precio, pasa de soles a dólares, de factura a boleta o de contado a
-- crédito, y la orden sigue «por aprobar». `aprobar_compra` y `rechazar_compra`
-- reciben solo el id: si la corrección entraba mientras Gerencia leía la
-- tarjeta, «Aprobar» aprobaba el monto nuevo, que nadie de Gerencia vio, y la
-- pantalla decía «Compra aprobada». También cuando Requerimientos pasaba el
-- requerimiento a otra unidad, y en la orden de servicio con su código interno
-- (el gasto iba a otra unidad) y su detracción.
-- Lo encontró la supervisión del 23/12/2026 (punto 10).
--
-- Ahora la pantalla manda lo que muestra y la base lo compara con lo que la
-- orden dice en ese momento, con la fila tomada (`for update`). Si no es lo
-- mismo, no decide nada y dice qué cambió: «el monto sin IGV pasó de … a …». Es
-- la misma regla que ya siguen el costo del subcontrato
-- (`subcontratos_decidir_costo`, por su monto) y la anulación de un trámite (por
-- la fecha de su pedido).
--
-- - Van en funciones nuevas, delante de las que ya aprueban y rechazan, que no
--   se tocan: siguen siendo ellas las que deciden, avisan y ponen sus reglas, y
--   la aplicación de antes de este cambio las sigue llamando igual.
-- - El monto se compara con `montos_de_compras`, el subtotal que la pantalla
--   muestra como «Monto sin IGV»: cada línea a dos decimales, y la escrita con
--   IGV, desde lo que cobra el proveedor. La suma simple de cantidad × precio no
--   daba lo mismo, y una orden así no se habría podido aprobar nunca.
-- - Las líneas se comparan también: cambiar 10 y 5 por 5 y 10 deja el mismo
--   monto. Los números van como los lee el navegador (`float8`), que no guarda
--   entero un precio de muchas cifras. Y el nombre y la unidad de cada insumo:
--   Almacén revisa el material que Logística dio de alta en la compra, y 100
--   unidades de un remache pasaban a ser 100 cajas de un perno.
-- - Lo que la pantalla no pudo leer no llega y no se compara (quien aprueba sin
--   permiso para leer la tabla no sabe si va con factura): se decide igual.
-- - La orden ya aprobada con lo mismo que se manda contesta como antes: es el
--   mismo envío, que se repite cuando la respuesta se perdió. Si después de
--   aprobada cambió, lo dice, y que ya está aprobada.

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. La orden de compra
-- ─────────────────────────────────────────────────────────────────────────────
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
  'Qué cambió en una orden de compra desde lo que la pantalla de aprobación mostró (`p_visto`: monto, moneda, lineas, con_factura, condicion, dias, codigos y fecha; lo que no llega no se compara). Vacío si es la misma. Interna: la llama decidir_compra_segun_lo_visto.';

create or replace function public.decidir_compra_segun_lo_visto(p_compra uuid, p_aprueba boolean, p_motivo text, p_visto jsonb)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_oc     public.ordenes_compra_materiales%rowtype;
  v_cambio text;
begin
  if not public.es_aprobador_compras() then
    raise exception 'Solo el puesto que aprueba las compras puede aprobarlas o rechazarlas.' using errcode = 'insufficient_privilege';
  end if;
  if p_aprueba is null or p_visto is null or jsonb_typeof(p_visto) <> 'object' or not p_visto ?& array['monto', 'moneda'] then
    raise exception 'Falta decir qué decides y qué orden viste: vuelve a cargar la pantalla.' using errcode = 'check_violation';
  end if;
  select * into v_oc from public.ordenes_compra_materiales where id = p_compra for update;
  if not found then
    raise exception 'La compra no existe.';
  end if;
  -- La rechazada y la anulada ya no tienen líneas que comparar: qué pasa con ellas lo dice cada función.
  if v_oc.aprobacion = 'POR_APROBAR' or (p_aprueba and v_oc.aprobacion = 'APROBADA') then
    -- Corregir un requerimiento toma su fila y no la de la orden: se espera a que termine.
    perform 1 from public.requerimientos r
      where r.id in (select l.requerimiento_id from public.requerimiento_lineas l where l.orden_compra_id = p_compra)
      order by r.id for share;
    v_cambio := public.que_cambio_en_la_compra(p_compra, p_visto);
    if v_cambio is not null then
      if v_oc.aprobacion = 'APROBADA' then
        raise exception 'La % ya está aprobada, pero cambió mientras la mirabas: %.',
          public.nombre_de_oc(v_oc.numero, v_oc.referencia), v_cambio using errcode = 'check_violation';
      end if;
      raise exception 'La % cambió mientras la mirabas: %. Mira lo de ahora antes de decidir.',
        public.nombre_de_oc(v_oc.numero, v_oc.referencia), v_cambio using errcode = 'check_violation';
    end if;
  end if;
  if p_aprueba then
    return public.aprobar_compra(p_compra);
  end if;
  return public.rechazar_compra(p_compra, p_motivo);
end;
$$;

comment on function public.decidir_compra_segun_lo_visto(uuid, boolean, text, jsonb) is
  'Aprueba o rechaza una orden de compra solo si es la que la pantalla mostró (`p_visto`, ver que_cambio_en_la_compra); si cambió, no decide y dice qué cambió. Después llama a aprobar_compra o rechazar_compra, que ponen sus reglas. Solo quien aprueba las compras.';

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. La orden de servicio
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.que_cambio_en_el_servicio(p_id uuid, p_visto jsonb)
returns text
language plpgsql
stable
set search_path to 'public'
as $$
declare
  v_os     public.ordenes_servicio%rowtype;
  v_fecha  date;
  v_cambio text[] := array[]::text[];
begin
  select * into v_os from public.ordenes_servicio where id = p_id;

  -- «» es que se vio sin código.
  if p_visto ? 'codigo' and btrim(coalesce(p_visto->>'codigo', '')) is distinct from btrim(coalesce(v_os.codigo_interno, '')) then
    v_cambio := v_cambio || format('el código interno pasó de %s a %s',
      coalesce(nullif(btrim(p_visto->>'codigo'), ''), 'ninguno'), coalesce(nullif(btrim(v_os.codigo_interno), ''), 'ninguno'));
  end if;

  if p_visto ? 'detraccion' and ((p_visto #>> '{detraccion,afecta}')::boolean is distinct from v_os.detraccion_afecta
                                 or p_visto #>> '{detraccion,codigo}' is distinct from v_os.detraccion_codigo
                                 or p_visto #>> '{detraccion,motivo}' is distinct from v_os.detraccion_motivo) then
    v_cambio := v_cambio || case
      when v_os.detraccion_afecta is null then 'ahora falta definir su detracción'
      when v_os.detraccion_afecta then format('ahora lleva la detracción %s, del %s %%', v_os.detraccion_codigo, trim_scale(v_os.detraccion_porcentaje))
      when (p_visto #>> '{detraccion,afecta}')::boolean is false then 'cambió el motivo por el que no está sujeta a detracción'
      else 'ahora no está sujeta a detracción' end;
  end if;

  if p_visto ? 'fecha' then
    v_fecha := public.fecha_prometida_de_compra(null, p_id);
    if (p_visto->>'fecha')::date is distinct from v_fecha then
      v_cambio := v_cambio || format('la entrega pasó %s %s',
        coalesce('del ' || to_char((p_visto->>'fecha')::date, 'DD/MM/YYYY'), 'de no tener fecha'),
        coalesce('al ' || to_char(v_fecha, 'DD/MM/YYYY'), 'a no tenerla'));
    end if;
  end if;
  return nullif(array_to_string(v_cambio, '; '), '');
end;
$$;

comment on function public.que_cambio_en_el_servicio(uuid, jsonb) is
  'Qué cambió en una orden de servicio desde lo que la pantalla de aprobación mostró (`p_visto`: codigo, detraccion y fecha; lo que no llega no se compara). Su monto, su moneda y su pago no se corrigen una vez emitida. Vacío si es la misma. Interna: la llama decidir_servicio_segun_lo_visto.';

create or replace function public.decidir_servicio_segun_lo_visto(p_id uuid, p_aprueba boolean, p_motivo text, p_visto jsonb)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_os     public.ordenes_servicio%rowtype;
  v_cambio text;
begin
  if not public.es_aprobador_compras() then
    raise exception 'Solo el puesto que aprueba las compras puede aprobar o rechazar órdenes de servicio.' using errcode = 'insufficient_privilege';
  end if;
  if p_aprueba is null or p_visto is null or jsonb_typeof(p_visto) <> 'object' then
    raise exception 'Falta decir qué decides y qué orden viste: vuelve a cargar la pantalla.' using errcode = 'check_violation';
  end if;
  select * into v_os from public.ordenes_servicio where id = p_id for update;
  if not found then
    raise exception 'La orden de servicio no existe.';
  end if;
  if (v_os.aprobacion = 'POR_APROBAR' and v_os.estado = 'EMITIDA') or (p_aprueba and v_os.aprobacion = 'APROBADA') then
    v_cambio := public.que_cambio_en_el_servicio(p_id, p_visto);
    if v_cambio is not null then
      if v_os.aprobacion = 'APROBADA' then
        raise exception 'La % ya está aprobada, pero cambió mientras la mirabas: %.', v_os.numero, v_cambio using errcode = 'check_violation';
      end if;
      raise exception 'La % cambió mientras la mirabas: %. Mira lo de ahora antes de decidir.', v_os.numero, v_cambio using errcode = 'check_violation';
    end if;
  end if;
  if p_aprueba then
    return public.aprobar_orden_servicio(p_id);
  end if;
  return public.rechazar_orden_servicio(p_id, p_motivo);
end;
$$;

comment on function public.decidir_servicio_segun_lo_visto(uuid, boolean, text, jsonb) is
  'Aprueba o rechaza una orden de servicio solo si es la que la pantalla mostró (`p_visto`, ver que_cambio_en_el_servicio); si cambió, no decide y dice qué cambió. Después llama a aprobar_orden_servicio o rechazar_orden_servicio, que ponen sus reglas. Solo quien aprueba las compras.';

-- Las que comparan son de adentro: quien entra al sistema llama a las que deciden.
revoke all on function public.que_cambio_en_la_compra(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.que_cambio_en_el_servicio(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.decidir_compra_segun_lo_visto(uuid, boolean, text, jsonb) from public, anon;
revoke all on function public.decidir_servicio_segun_lo_visto(uuid, boolean, text, jsonb) from public, anon;
grant execute on function public.decidir_compra_segun_lo_visto(uuid, boolean, text, jsonb) to authenticated;
grant execute on function public.decidir_servicio_segun_lo_visto(uuid, boolean, text, jsonb) to authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. La cotización que Ventas corrige antes de que Gerencia la revise
--    La pantalla dice qué versión decide (`cotizaciones_pdf.version`) y la
--    acción no toca otra. Lo que faltaba en la base era el aviso: la corrección
--    de una rechazada avisa a Gerencia, pero la de una que sigue por revisar no
--    cambiaba el estado y salía callada (`fn_cotizacion_pdf_avisa`). La campana
--    es, además, lo que repinta la pantalla de quien la tiene abierta.
--    Va en su propio disparador para no reescribir el de todos los avisos.
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.fn_cotizacion_pdf_avisa_correccion_por_revisar()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_cliente text;
begin
  select c.razon_social into v_cliente from public.clientes c where c.id = new.cliente_id;
  perform public.notificar_a_permiso(
    'cotizaciones.revisar',
    'Cotización corregida',
    format('%s corrigió la %s de %s antes de que la revisaras: ahora va en la versión %s.',
           coalesce(public.puesto_de(new.registrado_por), 'Ventas'), new.numero,
           coalesce(v_cliente, 'un cliente'), new.version),
    '/cotizaciones/pdf', 'cotizaciones_pdf', new.id, public.usuario_actual());
  return null;
end;
$$;

revoke all on function public.fn_cotizacion_pdf_avisa_correccion_por_revisar() from public, anon, authenticated;

create or replace trigger trg_cotizacion_pdf_avisa_correccion_por_revisar
  after update on public.cotizaciones_pdf
  for each row
  when (old.estado = 'POR_REVISAR' and new.estado = 'POR_REVISAR' and new.version > old.version)
  execute function public.fn_cotizacion_pdf_avisa_correccion_por_revisar();
