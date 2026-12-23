-- =============================================================================
-- EL MARGEN Y EL COSTO DE CADA CÓDIGO: EL PRECIO QUE GERENCIA APROBÓ, Y LA
-- GARANTÍA POR SU OT
-- (supervisión del 23/12/2026, punto 02: orde3, codi0, codi4 y dos más)
-- -----------------------------------------------------------------------------
-- 1. Cuando Ventas corrige una cotización aprobada, la fila de la cotización
--    pasa a llevar el precio de la corrección, y el aprobado se archiva con su
--    versión (20261222100000). El margen, el presupuesto y el semáforo del
--    código y de la OT seguían leyendo la fila: usaban un precio que Gerencia
--    todavía no aprobaba o que ya había rechazado, y el cierre del costeo lo
--    habría congelado. En la misma OT, la pestaña «Cotización aprobada» decía el
--    bueno. La regla de la casa es una sola: lo de una corrección no vale hasta
--    que Gerencia la aprueba (docs/PERMISOS.md). La 20261127010000 decía lo
--    contrario para el costeo porque en esa fecha el precio aprobado no se
--    guardaba en ningún lado.
--
--    `cotizacion_lo_aprobado(cotización)` dice qué se aprobó: la fila, si está
--    aprobada; si no, la última versión que se archivó aprobada. La usan el
--    costeo del código y el margen de la OT (el presupuesto y el cierre salen de
--    ellos), y las tres lecturas de Facturación que tenían el mismo error: lo
--    vendido de un código, la bandeja y lo de cada unidad. El recorrido del
--    código cuenta también las unidades aprobadas. La bandeja dice
--    además la fecha y la carrocería de lo aprobado: con la corrección rechazada
--    ponía «Aprobada el» y el día del rechazo.
--
--    Si el IGV de la versión aprobada quedó sin confirmar (el formulario lo
--    exige, pero anotarlo puede fallar), el margen sale vacío como antes, y el
--    expediente de la OT lo pregunta con el precio aprobado. Con una corrección
--    abierta esa respuesta iba a la corrección y pisaba lo que Ventas dijo de
--    ella: desde aquí va a la versión aprobada (`confirmar_igv_cotizacion`).
--
-- 2. La garantía y el mantenimiento se costean por el número de su OT
--    (20261120500000), pero la merma que Diseño evalúa y el presupuesto que se
--    fija en esas OT iban al código de la unidad: la merma de la garantía
--    reemplazaba a la de fabricación y los dos presupuestos se sumaban. Desde
--    aquí los dos van con `codigo_de_costeo_de_la_ot`, como los gastos de la OT,
--    y con ellos lo que el almacén saca para esa OT, sobre lo que se calcula la
--    merma: al elegir el vehículo, el almacén solo escribe el código de la
--    unidad, y se lo llevaba ella. Lo que sale con un RQ, o con otro código, va
--    donde dice.
--    El estado de cuenta de los contratistas tenía lo mismo con el número de OT:
--    al abrir una garantía, el trabajo de fabricación pasaba a mostrar esa OT.
--
-- 3. Lo que vuelve al proveedor sin reposición seguía contando como comprado, y
--    en la OC de dos códigos lo cargaba el que no era: al volver a la lista de lo
--    que falta comprar, su insumo se separa de la línea, y la línea entera
--    quedaba para el código que seguía en ella. Las compras de cada código van
--    desde aquí sin lo devuelto, por lo que le quedó a cada uno. No suman al
--    costo, pero sí dos cosas que se reparten con la misma cuenta, enteras y
--    entre lo que quedó de la OC: el IGV de la boleta de una parte, que se pagó y
--    no se recupera, y el descuento de una nota de crédito. Solo quedan sin
--    código si volvió todo y ningún insumo sigue en la OC, como hasta hoy.
--
-- 4. `codigo_interno_lineas` guarda un solo plan (`plan_cache_mode`): en una
--    conexión nueva, Postgres la planificaba otra vez en cada una de las
--    primeras llamadas, y cada lista la llama dos veces.
--
-- Nadie gana ni pierde un permiso, ninguna columna cambia y no se toca ninguna
-- fila. Con todas las cotizaciones aprobadas y sin OT de garantía ni de
-- mantenimiento (así está producción el 23/12/2026) solo cambian esas tres
-- cuentas en las OC con algo devuelto que no se repone; ese día no hay ninguna.
-- =============================================================================

-- 0. La guarda: se reescriben enteras, así que tienen que ser las que conoce el repositorio ----------
-- La primera huella es la de producción el 23/12/2026; la segunda, la que deja esta migración. Sin una
-- marca en el texto: si otra migración las cambia después, volver a correr esta se detiene en vez de
-- llevarse ese cambio.
do $$
declare
  conocidas constant jsonb := '{
    "margen_ot(uuid)": ["31a5d97beec1781a0967f69640473dee", "a3875ae517abdda41e79fe6f19ff145e"],
    "codigo_interno_lineas(text,boolean)": ["0a1ace0146220c80018ec2d41526616e", "ff7f7abbb690ab57d0de8f50b86c9f14"],
    "codigos_internos_costo_calculado(text)": ["bb161aca193fc68361cee063d7d22d72", "aecb7f59c97d7bf9f0ead27b83715d35"],
    "codigo_interno_lo_vendido(text)": ["043e0d1a3af3344c82682960b743b71f", "29d1c91585919dd8a70d992b13158da3"],
    "cotizaciones_para_facturar()": ["324b09d17d3f2e40ccc21a7924fd5791", "240707bfae4bb3555508f3d6d6b0721c"],
    "facturacion_por_unidad(uuid[])": ["2799a895d429a8b8c32672c3c819ede0", "bf1ea38c1601d90bb5f410046c53961b"],
    "estado_de_cuenta_contratistas(date)": ["c11d4303ea1b8d1daaf0383aedc9d613", "16b9fbb5022d68ea24797cee1195e738"],
    "confirmar_igv_cotizacion(uuid,boolean)": ["4d09f22eef99e4bf8e84b471d1779bfb", "242bc5aa1593b5fe24976d72e5306d0a"],
    "codigo_interno_recorrido(text)": ["3560c133732a6ff3ee8b64e044814868", "33055cded4c6f2b278fc607d87b0c572"],
    "codigo_interno_lineas_igv_de_parte(text)": ["d2d5e275f22c29843d4057051224c551", "b067eccd6f2b697fe359a69ad670001e"],
    "codigo_interno_lineas_nota_credito(text)": ["25a35c410808f07e54707dfda8b35d9b", "579a54b523acbe2d50d39dfda924f643"]
  }';
  firma text;
  huella text;
begin
  if to_regprocedure('public.codigo_de_costeo_de_la_ot(text,text,text)') is null
     or to_regprocedure('public.parte_de_unidad(numeric,integer,integer)') is null
     or not exists (select 1 from information_schema.columns
                     where table_schema = 'public' and table_name = 'cotizaciones_pdf_versiones' and column_name = 'cantidad_unidades') then
    raise exception 'Faltan migraciones anteriores (codigo_de_costeo_de_la_ot, parte_de_unidad o las unidades de cada versión de la cotización): esta base no está al día.';
  end if;
  for firma in select jsonb_object_keys(conocidas) loop
    select md5(replace(p.prosrc, E'\r', '')) into huella
      from pg_proc p where p.oid = to_regprocedure('public.' || firma);
    if huella is null then
      raise exception 'Falta la función %: esta base no tiene las migraciones anteriores.', firma;
    end if;
    if not conocidas -> firma ? huella then
      raise exception 'La función % no es la que conoce el repositorio (huella %): no se reemplaza. Avisa antes de seguir.', firma, huella;
    end if;
  end loop;
end $$;

-- 1. Lo que Gerencia aprobó de una cotización --------------------------------------------------------
-- Cálculo interno, sin permiso: lo llaman funciones que exigen el suyo. En plpgsql y con `rows 1`,
-- porque el costeo la pide una vez por cotización (skill `datos` › Rendimiento).
create or replace function public.cotizacion_lo_aprobado(p_cotizacion uuid)
returns table (monto numeric, moneda text, incluye_igv boolean, unidades integer, aprobada_en timestamptz, ultimo_igv boolean)
language plpgsql
stable
rows 1
set search_path to 'public'
as $$
#variable_conflict use_column
begin
  return query
  -- `incluye_igv` es el confirmado para esta versión: para el margen, el de una versión anterior no
  -- vale. `ultimo_igv` es el último que se confirmó, sea de la versión que sea: con ese muestra el
  -- total Facturación, y al abrir una corrección tiene que seguir en el mismo.
  select c.monto_venta::numeric, c.moneda::text, case when i.version = c.version then i.incluye_igv end,
         c.cantidad_unidades::integer, c.revisado_en, i.incluye_igv
    from public.cotizaciones_pdf c
    left join public.cotizaciones_pdf_igv i on i.cotizacion_id = c.id
   where c.id = p_cotizacion and c.estado = 'APROBADA';
  if found then
    return;
  end if;
  -- En corrección o con la corrección rechazada: lo último que se aprobó. Al archivar una versión
  -- aprobada, `rechazado_en` guarda cuándo la revisó Gerencia, es decir, cuándo la aprobó. Las unidades
  -- se archivan desde la 20261223100000; en una versión de antes, las de la fila.
  return query
  select v.monto_venta::numeric, v.moneda::text, v.incluye_igv,
         coalesce(v.cantidad_unidades, c.cantidad_unidades)::integer, v.rechazado_en,
         (select x.incluye_igv from public.cotizaciones_pdf_versiones x
           where x.cotizacion_id = c.id and x.version <= v.version and x.incluye_igv is not null
           order by x.version desc limit 1)
    from public.cotizaciones_pdf c
    join public.cotizaciones_pdf_versiones v on v.cotizacion_id = c.id
   where c.id = p_cotizacion and c.estado <> 'ANULADA' and v.estado_al_archivar = 'APROBADA'
   order by v.version desc
   limit 1;
end;
$$;
comment on function public.cotizacion_lo_aprobado(uuid) is
  'Lo que Gerencia aprobó de una cotización: el total, la moneda, si trae IGV (vacío si no se confirmó para esa versión), las unidades, cuándo, y el último IGV confirmado hasta esa versión, que es el que usa Facturación. La fila si está aprobada; con una corrección por revisar o rechazada, la última versión que se archivó aprobada. Una fila, o ninguna si nunca se aprobó o está anulada. Sin pedir permiso: la llaman el costeo, el margen y Facturación, que exigen el suyo. Migración 20270102100000.';
revoke all on function public.cotizacion_lo_aprobado(uuid) from public, anon, authenticated;

-- Lo devuelto al proveedor que no se repone, por línea de OC: lo mismo que `sin_reponer` de
-- `cuenta_de_la_linea_de_compra`, de todas las líneas a la vez.
create or replace function public.compras_devueltas_sin_reponer()
returns table (detalle_id uuid, cantidad numeric, hasta timestamptz)
language plpgsql
stable
rows 50
set search_path to 'public'
as $$
#variable_conflict use_column
begin
  return query
  select m.orden_compra_detalle_id, sum(m.cantidad::numeric - r.repuesto),
         max(greatest(m.registrado_en, m.reposicion_cancelada_en))
    from public.movimientos_materiales m
    cross join lateral (
      select coalesce(sum(x.cantidad::numeric), 0) as repuesto
        from public.movimientos_materiales x
       where x.repone_devolucion = m.id) r
   where m.tipo = 'DEVOLUCION_PROVEEDOR' and not m.se_repone and m.orden_compra_detalle_id is not null
   group by m.orden_compra_detalle_id
  having sum(m.cantidad::numeric - r.repuesto) > 0;
end;
$$;
comment on function public.compras_devueltas_sin_reponer() is
  'Cuánto de cada línea de OC volvió al proveedor y no se repone, y desde cuándo está así. Sin pedir permiso: la llaman las líneas del costeo, que solo leen funciones con el suyo. Migración 20270102100000.';
revoke all on function public.compras_devueltas_sin_reponer() from public, anon, authenticated;

-- De esas líneas, cuánto le quedó a cada insumo de los RQ. El RQ que ya se entregó no se separa
-- para comprar otra vez: sigue con todo lo que pidió, y sin esto lo devuelto por un código se le
-- descontaba también al otro. El reparto es el de la compra (`llegado_de_la_linea_de_compra`):
-- primero lo que tiene entregado cada uno y lo demás en el orden de los RQ. Pero con lo entregado
-- al momento de la última devolución, no con lo de hoy: lo que el taller entregue o regrese al
-- almacén después no es una compra, y no mueve las cuentas de la OC hasta que haya otra devolución
-- o se cancele una reposición: ahí se reparte otra vez con lo entregado en ese momento.
create or replace function public.insumos_que_quedan_tras_devolver()
returns table (linea_id uuid, quedo numeric)
language plpgsql
stable
rows 50
set search_path to 'public'
as $$
#variable_conflict use_column
begin
  return query
  with l as (
    select l.id, d.id as detalle_id, d.cantidad - v.cantidad as neto, r.creado_en, r.numero, l.item, f.falta,
           least(f.falta, greatest(coalesce((
             select sum(greatest(m.cantidad::numeric - coalesce((
                      select sum(x.cantidad::numeric) from public.movimientos_materiales x
                       where x.devolucion_de = m.id and x.tipo = 'INGRESO' and x.registrado_en <= v.hasta), 0), 0))
               from public.movimientos_materiales m
              where m.requerimiento_linea_id = l.id and m.tipo = 'SALIDA' and m.registrado_en <= v.hasta), 0)
             - coalesce(l.cantidad_en_stock, 0), 0))::numeric as entregado
      from public.compras_devueltas_sin_reponer() v
      join public.orden_compra_material_detalles d on d.id = v.detalle_id
      join public.requerimiento_lineas l on l.orden_compra_detalle_id = d.id
      join public.requerimientos r on r.id = l.requerimiento_id and r.estado <> 'ANULADO'
      cross join lateral (select greatest(l.cantidad - coalesce(l.cantidad_en_stock, 0), 0)::numeric as falta) f
  ), c as (
    select l.*,
           coalesce(sum(l.falta - l.entregado) over (partition by l.detalle_id order by l.creado_en, l.numero, l.item
                                                     rows between unbounded preceding and 1 preceding), 0) as antes,
           greatest(l.neto - sum(l.entregado) over (partition by l.detalle_id), 0) as libre
      from l
  )
  select c.id, c.entregado + least(c.falta - c.entregado, greatest(c.libre - c.antes, 0))
    from c;
end;
$$;
comment on function public.insumos_que_quedan_tras_devolver() is
  'En las líneas de OC con algo devuelto al proveedor que no se repone, cuánto le quedó a cada insumo de los RQ, con lo que cada uno tenía entregado al devolver. Las demás líneas no salen: valen por lo que pidieron. Sin pedir permiso: la llaman las líneas del costeo. Migración 20270102100000.';
revoke all on function public.insumos_que_quedan_tras_devolver() from public, anon, authenticated;

-- 2. El margen de la OT: su parte del precio que Gerencia aprobó ---------------------------------------
CREATE OR REPLACE FUNCTION public.margen_ot(p_orden uuid)
 RETURNS TABLE(moneda_venta text, precio_venta numeric, incluye_igv boolean, precio_neto numeric, cambio_venta numeric, precio_neto_pen numeric, costo_pen numeric, margen_pen numeric, margen_pct numeric, despachos_sin_precio integer, lineas_sin_cambio integer)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  -- La tasa del IGV en el Perú desde 2011.
  c_igv constant numeric := 0.18;
  v_moneda text;
  v_precio numeric;
  v_igv boolean;
  v_fecha date;
  v_neto numeric;
  v_cambio numeric;
  v_neto_pen numeric;
  v_costo numeric;
  v_cerrado numeric;
  v_sin_precio integer;
  v_sin_cambio integer;
begin
  perform public.exigir_permiso('costos.ver');
  if not (public.es_admin() or public.tiene_permiso('cotizaciones.ver_pdf_comercial')) then
    raise exception 'El margen se calcula con el precio de venta, que tu puesto no ve.'
      using errcode = 'insufficient_privilege';
  end if;
  if not public.puede_ver_orden(p_orden) then
    raise exception 'No tienes acceso a esta OT.' using errcode = 'insufficient_privilege';
  end if;

  -- El precio de esta unidad: su parte del total que Gerencia aprobó. El de una
  -- corrección por revisar o rechazada no cuenta (20270102100000).
  select a.moneda, public.parte_de_unidad(a.monto, a.unidades, coalesce(o.numero_de_unidad, 1)),
         a.incluye_igv,
         o.fecha_registro::date
    into v_moneda, v_precio, v_igv, v_fecha
    from public.ordenes_trabajo o
    left join lateral public.cotizacion_lo_aprobado(o.cotizacion_pdf_id) a on true
   where o.id = p_orden;

  select coalesce(sum(s.monto_pen), 0),
         count(*) filter (where s.fuente = 'MATERIALES_SIN_PRECIO'),
         count(*) filter (where s.moneda = 'USD' and s.monto_pen is null)
    into v_costo, v_sin_precio, v_sin_cambio
    from public.costeo_ot_en_soles(p_orden) s;

  -- Con el costo cerrado, el margen es el de ese costo.
  select c.costo_pen into v_cerrado from public.ot_cierres_costo c where c.orden_id = p_orden;
  if found then
    v_costo := v_cerrado;
    v_sin_precio := 0;
    v_sin_cambio := 0;
  end if;

  v_neto := case when v_igv then round(v_precio / (1 + c_igv), 2)
                 when v_igv = false then v_precio end;
  -- Un precio en dólares se pasa con el cambio de COMPRA del día en que se
  -- registró la OT: es cuando la venta quedó comprometida.
  v_cambio := case when v_moneda = 'USD' then public.cambio_del_dia(v_fecha, 'COMPRA') end;
  v_neto_pen := case when v_moneda = 'PEN' then v_neto
                     when v_moneda = 'USD' then round(v_neto * v_cambio, 2) end;

  return query select
    v_moneda, v_precio, v_igv, v_neto, v_cambio, v_neto_pen, v_costo,
    case when v_neto_pen is not null then v_neto_pen - v_costo end,
    case when v_neto_pen > 0 then round((v_neto_pen - v_costo) / v_neto_pen * 100, 1) end,
    v_sin_precio, v_sin_cambio;
end;
$function$;
comment on function public.margen_ot(uuid) is
  'El precio de venta de la OT (su parte de lo que Gerencia aprobó, no de una corrección por revisar o rechazada), sin IGV y en soles, su costo y su margen. Exige costos.ver y cotizaciones.ver_pdf_comercial. Migración 20270102100000.';

-- 3. Las líneas del costeo: la merma va al código con que se costea su OT ------------------------------
CREATE OR REPLACE FUNCTION public.codigo_interno_lineas(p_codigo text, p_mano_obra boolean)
 RETURNS TABLE(codigo text, fuente text, fecha date, concepto text, detalle text, cantidad numeric, unidad text, horas numeric, precio_unitario numeric, moneda text, monto numeric, sin_precio integer, documento text, referencia_id uuid)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
 -- Un solo plan desde la primera llamada. Si otra migración la reescribe, tiene que
 -- repetir esta línea: `create or replace` sin ella la quita sin avisar.
 SET plan_cache_mode TO 'force_generic_plan'
AS $function$
#variable_conflict use_column
declare
  v_codigo text := public.normalizar_codigo_interno(p_codigo);
  -- El mes en curso todavía reparte con las horas que van: su parte es provisional.
  v_mes date := date_trunc('month', now() at time zone 'America/Lima')::date;
begin
  return query
  with tareo as (
    select public.normalizar_codigo_interno(t.codigo_interno) as codigo, t.fecha, t.horas, t.costo, t.trabajador_id,
           l.reporte_id, l.trabajo_id, case when l.id is null then t.labor end as labor
      from public.tareos t
      left join public.reporte_diario_personal l on l.id = t.reporte_linea_id
     where p_mano_obra and t.anulado_en is null
  ), espera as (
    -- Una línea de un reporte vigente que no tiene tareo: su persona no tiene costo mensual.
    select public.normalizar_codigo_interno(r.codigo_interno) as codigo, l.fecha, l.horas, l.trabajador_id,
           l.reporte_id, l.trabajo_id, null::text as labor
      from public.reporte_diario_personal l
      join public.reportes_diarios r on r.id = l.reporte_id
     where p_mano_obra and r.anulado_en is null
       and not exists (select 1 from public.tareos t where t.reporte_linea_id = l.id)
  ), horas as (
    select 'MANO_OBRA'::text as fuente, x.codigo, x.fecha, x.horas, x.costo, x.trabajador_id, x.reporte_id, x.trabajo_id, x.labor from tareo x
    union all
    select 'MANO_OBRA_SIN_COSTO', e.codigo, e.fecha, e.horas, null::numeric, e.trabajador_id, e.reporte_id, e.trabajo_id, e.labor from espera e
  ), salida_base as (
    select m.id, m.registrado_en, m.material_id, m.precio_unitario, m.moneda, m.documento_referencia, rq.numero as rq_numero,
           -- Lo que salió para la OT de una garantía o un mantenimiento es de esa OT y no
           -- de la unidad: el mismo código donde va su merma. Al elegir el vehículo, el
           -- almacén escribe solo el código de la unidad; con otro código o con un RQ,
           -- manda ese. Anulada la OT, queda en la unidad; si la unidad no tiene código,
           -- sigue con el número de la OT: ya salió del almacén y alguien lo carga.
           public.normalizar_codigo_interno(coalesce(case when ot.tipo_trabajo in ('GARANTIA', 'MANTENIMIENTO')
                                                           and ot.estado <> 'ANULADA' and m.requerimiento_linea_id is null
                                                           and (m.codigo_interno is null
                                                                or public.normalizar_codigo_interno(m.codigo_interno)
                                                                   = public.normalizar_codigo_interno(uo.codigo_interno))
                                                          then public.codigo_de_costeo_de_la_ot(ot.tipo_trabajo::text, ot.numero, null) end,
                                                     m.codigo_interno, rq.codigo_interno, u.codigo_interno, uo.codigo_interno,
                                                     case when m.unidad_id is null then m.codigo_unidad end,
                                                     case when ot.tipo_trabajo in ('GARANTIA', 'MANTENIMIENTO') then public.codigo_de_la_ot(ot.numero) end)) as codigo,
           -- La anulada carga su material, pero no una parte de lo que se reparte entre los que trabajan.
           coalesce(ot.estado = 'ANULADA' and coalesce(m.codigo_interno, rq.codigo_interno, u.codigo_interno, uo.codigo_interno) is null
                    and m.unidad_id is not null, false) as solo_de_ot_anulada,
           greatest(m.cantidad - coalesce((select sum(x.cantidad) from public.movimientos_materiales x
                                            where x.devolucion_de = m.id), 0), 0)::numeric as cantidad,
           date_trunc('month', m.registrado_en at time zone 'America/Lima')::date as periodo
      from public.movimientos_materiales m
      left join public.requerimiento_lineas rl on rl.id = m.requerimiento_linea_id
      left join public.requerimientos rq on rq.id = rl.requerimiento_id
      left join public.unidades u on u.id = m.unidad_id
      left join public.ordenes_trabajo ot on ot.id = m.orden_id
      left join public.unidades uo on uo.id = ot.unidad_id
     where m.tipo in ('SALIDA', 'DESPACHO')
  ), trabajo as (
    -- Los códigos que trabajaron cada mes: con horas del reporte diario o de
    -- RR. HH., o con una salida del almacén. Es lo que se llama «activo» al
    -- repartir los gastos del mes y lo cargado a TODOS LOS ACTIVOS. Solo dice
    -- qué códigos y qué meses, sin horas ni costos: por eso se arma también
    -- cuando no se pide la mano de obra (el gasto por código de Requerimientos
    -- reparte igual que Gerencia).
    select distinct date_trunc('month', t.fecha)::date as periodo, public.normalizar_codigo_interno(t.codigo_interno) as codigo
      from public.tareos t
     where t.anulado_en is null
    union
    select distinct date_trunc('month', l.fecha)::date, public.normalizar_codigo_interno(r.codigo_interno)
      from public.reporte_diario_personal l
      join public.reportes_diarios r on r.id = l.reporte_id
     where r.anulado_en is null
       and not exists (select 1 from public.tareos t where t.reporte_linea_id = l.id)
    union
    select distinct s.periodo, s.codigo
      from salida_base s
     where s.cantidad > 0 and not s.solo_de_ot_anulada
  ), activo as (
    -- Entre quiénes se reparte lo cargado a todos: las unidades. PLANTA y OFICINA
    -- no lo son.
    select t.periodo, t.codigo, count(*) over (partition by t.periodo) as n
      from trabajo t
     where t.codigo is not null and t.codigo not in ('PLANTA', 'OFICINA', 'TODOS LOS ACTIVOS')
  ), movido as (
    -- Entre quiénes se reparten los gastos del mes: los mismos de la
    -- 20261017300000, todos menos PLANTA. TODOS LOS ACTIVOS no recibe: lo suyo ya
    -- está repartido.
    select t.periodo, t.codigo
      from trabajo t
     where t.codigo is not null and t.codigo not in ('PLANTA', 'TODOS LOS ACTIVOS')
  ), salida as (
    select s.id, s.registrado_en, s.material_id, s.precio_unitario, s.moneda, s.documento_referencia, s.rq_numero,
           s.codigo, s.cantidad, null::bigint as entre, false as a_todos
      from salida_base s
     where s.codigo is distinct from 'TODOS LOS ACTIVOS'
    union all
    -- Lo cargado a todos: una parte igual para cada código que trabajó el mes de
    -- la salida. Sin ninguno, la salida entera queda en TODOS LOS ACTIVOS.
    select s.id, s.registrado_en, s.material_id, s.precio_unitario, s.moneda, s.documento_referencia, s.rq_numero,
           coalesce(a.codigo, s.codigo), case when a.n is null then s.cantidad else s.cantidad / a.n end, a.n, true
      from salida_base s
      left join activo a on a.periodo = s.periodo
     where s.codigo = 'TODOS LOS ACTIVOS'
  ), valorizada as (
    -- El precio de la salida sale de `precio_de_salida`, el mismo que usan el
    -- costeo de la OT y la Valorización de Logística (20261027110000).
    select s.*, p.precio, p.moneda as moneda_val
      from salida s
      left join lateral public.precio_de_salida(s.material_id, s.registrado_en, s.precio_unitario, s.moneda, s.id) p on true
     where s.codigo is not null and s.cantidad > 0
       and (v_codigo is null or s.codigo = v_codigo)
  ), porcion as (
    -- Lo que faltaba de los insumos que cubre cada línea de OC, por el código de su RQ.
    select rl.orden_compra_detalle_id as detalle_id, public.normalizar_codigo_interno(rq.codigo_interno) as codigo,
           sum(greatest(rl.cantidad - coalesce(rl.cantidad_en_stock, 0), 0))::numeric as falta,
           -- Si algo volvió al proveedor y no se repone, lo que le quedó a cada insumo (20270102100000).
           sum(coalesce(q.quedo, greatest(rl.cantidad - coalesce(rl.cantidad_en_stock, 0), 0)))::numeric as quedo
      from public.requerimiento_lineas rl
      join public.requerimientos rq on rq.id = rl.requerimiento_id
      left join public.insumos_que_quedan_tras_devolver() q on q.linea_id = rl.id
     where rl.orden_compra_detalle_id is not null
     group by 1, 2
  ), reparto as (
    -- La parte de la línea que va a cada código; si nada faltaba, a partes iguales.
    select p.detalle_id, p.codigo,
           coalesce(p.quedo / nullif(sum(p.quedo) over (partition by p.detalle_id), 0),
                    p.falta / nullif(sum(p.falta) over (partition by p.detalle_id), 0),
                    1.0 / count(*) over (partition by p.detalle_id))::numeric as parte
      from porcion p
  ), compra_linea as (
    -- La línea sin insumos (la directa, o la OC de antes) va entera al código de la OC.
    -- Lo que volvió al proveedor sin reposición no cuenta como comprado: su insumo se
    -- separa de la línea para comprarlo otra vez, y sin descontarlo el código que se
    -- queda en la línea cargaba con ella entera (20270102100000).
    select c.id, coalesce(r.codigo, public.normalizar_codigo_interno(c.codigo_interno)) as codigo,
           d.id as detalle_id, d.precio_unitario, v.cantidad is not null as con_devuelto,
           (d.cantidad - coalesce(v.cantidad, 0)) * d.precio_unitario * coalesce(r.parte, 1) as importe
      from public.ordenes_compra_materiales c
      left join public.orden_compra_material_detalles d on d.orden_compra_id = c.id
      left join reparto r on r.detalle_id = d.id
      left join public.compras_devueltas_sin_reponer() v on v.detalle_id = d.id
     where c.aprobacion not in ('RECHAZADA', 'ANULADA')
  ), compra as (
    select l.codigo, c.id, public.nombre_de_oc(c.numero, c.referencia) as numero,
           (c.creado_en at time zone 'America/Lima')::date as fecha, c.proveedor, c.moneda,
           coalesce(sum(l.importe) filter (where l.precio_unitario is not null), 0)::numeric as monto,
           count(l.detalle_id) filter (where l.precio_unitario is null)::integer as sin_precio,
           count(l.detalle_id)::numeric as lineas, bool_or(l.con_devuelto) as con_devuelto
      from compra_linea l
      join public.ordenes_compra_materiales c on c.id = l.id
     where l.codigo is not null
     group by l.codigo, c.id
  ), por_horas as (
    -- Las horas de cada unidad en cada mes: la base del reparto POR HORAS y del
    -- sueldo de la oficina.
    select h.periodo, h.codigo, h.horas, h.total, h.codigos
      from public.horas_por_codigo_del_mes(null) h
     where p_mano_obra
  ), gasto_mes as (
    -- POR HORAS, cada unidad lleva la parte del gasto de sus horas en el mes. Los
    -- registrados antes con TASA llevan esa tasa; en partes iguales, su parte.
    -- La línea lleva el día en que se registró el gasto, no el 1 del mes: el
    -- gasto en dólares toma el cambio de Tesorería de ese día, y cambio_del_dia
    -- solo mira diez días atrás (con el día 1 quedaba sin cambio y trababa el cierre).
    select m.codigo, g.id, g.periodo, (g.creado_en at time zone 'America/Lima')::date as registrado,
           g.descripcion, g.monto, g.moneda, g.reparto, g.tasa, c.nombre,
           count(*) over (partition by g.id) as n, null::numeric as horas, null::numeric as total, null::numeric as parte
      from public.gastos_generales_mes g
      join public.conceptos_gasto_general c on c.codigo = g.concepto
      join movido m on m.periodo = g.periodo
     where p_mano_obra and g.estado = 'ACTIVO' and g.reparto <> 'HORAS'
    union all
    select h.codigo, g.id, g.periodo, (g.creado_en at time zone 'America/Lima')::date,
           g.descripcion, g.monto, g.moneda, g.reparto, g.tasa, c.nombre,
           h.codigos::bigint, h.horas, h.total,
           -- Cada parte al céntimo, y lo que el redondeo deja suelto a la unidad con
           -- más horas: el gasto entero queda repartido, ni un céntimo de más o de menos.
           round(g.monto * h.horas / h.total, 2)
           + case when row_number() over (partition by g.id order by h.horas desc, h.codigo) = 1
                  then g.monto - sum(round(g.monto * h.horas / h.total, 2)) over (partition by g.id) else 0 end as parte
      from public.gastos_generales_mes g
      join public.conceptos_gasto_general c on c.codigo = g.concepto
      join por_horas h on h.periodo = g.periodo
     where p_mano_obra and g.estado = 'ACTIVO' and g.reparto = 'HORAS'
  ), oficina as (
    -- El sueldo de la oficina de cada mes, que se reparte igual que un gasto POR
    -- HORAS, con el residuo del redondeo a la unidad con más horas.
    select o.periodo, o.monto, h.codigo, h.horas, h.total, h.codigos,
           round(o.monto * h.horas / h.total, 2)
           + case when row_number() over (partition by o.periodo order by h.horas desc, h.codigo) = 1
                  then o.monto - sum(round(o.monto * h.horas / h.total, 2)) over (partition by o.periodo) else 0 end as parte
      from public.sueldos_oficina_del_mes(null) o
      join por_horas h on h.periodo = o.periodo
     where p_mano_obra and o.monto > 0
  ), merma as (
    -- La merma que Diseño evaluó en la OT va sobre los materiales con precio del
    -- código con que se costea esa OT: la de fabricación, el de su unidad; la
    -- garantía y el mantenimiento, el de su número. Si el código tiene varias OT
    -- con merma, manda la última evaluada: sumarlas cobraría dos veces el mismo acero.
    select distinct on (k.codigo) k.codigo, k.id, k.porcentaje, k.motivo, k.fecha, k.numero
      from (select public.codigo_de_costeo_de_la_ot(o.tipo_trabajo::text, o.numero, u.codigo_interno) as codigo,
                   mm.id, mm.porcentaje, mm.motivo, mm.registrado_en,
                   (mm.registrado_en at time zone 'America/Lima')::date as fecha, o.numero
              from public.ot_mermas mm
              join public.ordenes_trabajo o on o.id = mm.orden_id
              left join public.unidades u on u.id = o.unidad_id
             where p_mano_obra and mm.porcentaje > 0 and o.estado::text <> 'ANULADA') k
     where k.codigo is not null
     order by k.codigo, k.registrado_en desc, k.id
  )
  select h.codigo, h.fuente, h.fecha,
         coalesce(tr.descripcion, case when h.reporte_id is not null then 'Personal general del reporte' end,
                  h.labor, 'Horas cargadas por Recursos Humanos')::text,
         coalesce(rd.asunto, 'Cargadas por Recursos Humanos')::text,
         count(distinct h.trabajador_id)::numeric,
         case when count(distinct h.trabajador_id) = 1 then 'persona' else 'personas' end::text,
         sum(h.horas)::numeric, null::numeric, 'PEN'::text,
         case when h.fuente = 'MANO_OBRA' then round(sum(h.costo), 2) end,
         0, null::text, h.reporte_id
    from horas h
    left join public.reporte_diario_trabajos tr on tr.id = h.trabajo_id
    left join public.reportes_diarios rd on rd.id = h.reporte_id
   where h.codigo is not null and (v_codigo is null or h.codigo = v_codigo)
   group by h.codigo, h.fuente, h.fecha, h.reporte_id, h.trabajo_id, h.labor, tr.descripcion, rd.asunto
  union all
  select v.codigo, case when v.precio is null then 'MATERIALES_SIN_PRECIO' else 'MATERIALES' end,
         (v.registrado_en at time zone 'America/Lima')::date, mat.descripcion::text,
         (case when not v.a_todos then v.documento_referencia
               when v.entre is null then concat_ws(' · ', 'Cargado a todos los activos: ningún código trabajó ese mes todavía, se reparte cuando alguno trabaje', v.documento_referencia)
               when v.entre = 1 then concat_ws(' · ', 'Cargado a todos los activos: todo a este código, el único que trabajó ese mes', v.documento_referencia)
               else concat_ws(' · ', 'Cargado a todos los activos: partes iguales entre los ' || v.entre || ' códigos que trabajaron ese mes', v.documento_referencia)
          end)::text,
         v.cantidad, um.codigo::text, null::numeric, v.precio, v.moneda_val::text,
         case when v.precio is null then null else round(v.cantidad * v.precio, 2) end,
         case when v.precio is null then 1 else 0 end, v.rq_numero::text, v.id
    from valorizada v
    join public.materiales mat on mat.id = v.material_id
    left join public.unidades_medida um on um.id = mat.unidad_medida_id
  union all
  select c.codigo, 'COMPRAS', c.fecha, c.proveedor::text,
         case when c.con_devuelto then 'Sin lo devuelto al proveedor que no se repone' end::text, c.lineas,
         case when c.lineas = 1 then 'línea' else 'líneas' end::text, null::numeric, null::numeric, c.moneda::text,
         round(c.monto, 2), c.sin_precio, c.numero::text, c.id
    from compra c
   where c.codigo is not null and (v_codigo is null or c.codigo = v_codigo)
  union all
  select g.codigo, 'GASTOS_DEL_MES', g.registrado, (g.nombre || ' ' || to_char(g.periodo, 'MM/YYYY'))::text,
         (case when g.reparto = 'TASA' then trim(trailing '.' from to_char(g.tasa, 'FM990.999')) || ' % de ' || g.descripcion
               when g.reparto = 'HORAS' and g.periodo >= v_mes and g.n = 1 then 'Por ahora todo a este código, la única unidad con horas este mes (el mes no termina) · ' || g.descripcion
               when g.reparto = 'HORAS' and g.n = 1 then 'Todo a este código, la única unidad con horas ese mes · ' || g.descripcion
               when g.reparto = 'HORAS' then case when g.periodo >= v_mes then 'Por ahora, por horas: ' else 'Por horas: ' end || trim(trailing '.' from to_char(g.horas, 'FM999,999,990.99')) || ' de ' || trim(trailing '.' from to_char(g.total, 'FM999,999,990.99'))
                                             || ' h del mes, entre ' || g.n || ' unidades · ' || g.descripcion
               when g.n = 1 then 'Todo a este código, el único que trabajó ese mes · ' || g.descripcion
               else 'Partes iguales entre los ' || g.n || ' códigos que trabajaron ese mes · ' || g.descripcion end)::text,
         1::numeric, null::text, null::numeric, g.monto, g.moneda::text,
         case when g.reparto = 'TASA' then round(g.monto * g.tasa / 100, 2)
              when g.reparto = 'HORAS' then g.parte
              else round(g.monto / g.n, 2) end,
         0, null::text, g.id
    from gasto_mes g
   where v_codigo is null or g.codigo = v_codigo
  union all
  select o.codigo, 'GASTOS_DEL_MES', o.periodo, ('Sueldos de la oficina ' || to_char(o.periodo, 'MM/YYYY'))::text,
         (case when o.codigos = 1 and o.periodo >= v_mes then 'Por ahora todo a este código, la única unidad con horas este mes (el mes no termina)'
               when o.codigos = 1 then 'Todo a este código, la única unidad con horas ese mes'
               else case when o.periodo >= v_mes then 'Por ahora, por horas: ' else 'Por horas: ' end || trim(trailing '.' from to_char(o.horas, 'FM999,999,990.99')) || ' de ' || trim(trailing '.' from to_char(o.total, 'FM999,999,990.99'))
                    || ' h del mes, entre ' || o.codigos || ' unidades' end
          || ' · pagos de la oficina registrados por RR. HH.')::text,
         1::numeric, null::text, null::numeric, o.monto, 'PEN'::text,
         o.parte,
         0, null::text, null::uuid
    from oficina o
   where v_codigo is null or o.codigo = v_codigo
  union all
  select v.codigo, 'MERMA', mm.fecha,
         ('Merma de material ' || trim(trailing '.' from to_char(mm.porcentaje, 'FM990.99')) || ' %')::text,
         ('Evaluada por Diseño en la OT ' || mm.numero || ' · ' || mm.motivo)::text,
         1::numeric, null::text, null::numeric, null::numeric, v.moneda_val::text,
         round(sum(round(v.cantidad * v.precio, 2)) * mm.porcentaje / 100, 2),
         0, mm.numero::text, mm.id
    from valorizada v
    join merma mm on mm.codigo = v.codigo
   where v.precio is not null and v.moneda_val in ('PEN', 'USD')
   group by v.codigo, v.moneda_val, mm.id, mm.fecha, mm.porcentaje, mm.motivo, mm.numero
  union all
  select * from public.codigo_interno_lineas_servicio(v_codigo)
  union all
  select * from public.codigo_interno_lineas_subcontrato(v_codigo)
  union all
  select * from public.codigo_interno_lineas_nota_credito(v_codigo)
  union all
  -- El IGV de la boleta de una parte de una OC con factura (20261022210000).
  select * from public.codigo_interno_lineas_igv_de_parte(v_codigo)
  union all
  select * from public.codigo_interno_lineas_caja(v_codigo) where p_mano_obra
  union all
  select * from public.codigo_interno_lineas_recargo(v_codigo) where p_mano_obra
  union all
  select * from public.codigo_interno_lineas_gastos_ot(v_codigo) where p_mano_obra
  union all
  -- El ajuste de la planilla de taller del mes (20261026210000).
  select * from public.codigo_interno_lineas_planilla(v_codigo) where p_mano_obra
   order by 1, 3 desc, 2, 4;
end;
$function$;
comment on function public.codigo_interno_lineas(text, boolean) is
  'Las líneas del costeo de un código interno (o de todos), sin pedir permiso: mano de obra, materiales (lo salido con el código TODOS LOS ACTIVOS se reparte en partes iguales entre los códigos que trabajaron ese mes), compras (no van al total; sin lo devuelto al proveedor que no se repone; la OC con insumos de varios códigos se reparte entre ellos), órdenes de servicio, recibos por honorarios de los subcontratos y, cuando se pide la mano de obra, los gastos del mes (por horas de cada unidad en el mes, con el sueldo de la oficina; los registrados antes con tasa o en partes iguales, así), los egresos de caja con el código, los gastos aprobados en la OT de la unidad, la merma que Diseño evaluó en ella (la de una garantía o un mantenimiento, en el código de su OT) y el recargo de las horas extras. Solo la llaman codigo_interno_costeo (Gerencia), codigos_internos_costo, codigo_interno_gasto y codigos_internos_gasto (Requerimientos, sin la mano de obra) y codigo_interno_compras. documento de las líneas de compras, del IGV de la boleta de una parte y de la nota de crédito: el nombre de la OC armado por nombre_de_oc.';

-- 4. El costeo de cada código: el precio aprobado, y el presupuesto de cada OT en su código ------------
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
    -- Lo que Gerencia aprobó en la cotización de las OT del código: a cada código
    -- vigente de la cotización, su parte del total. El precio de una corrección no
    -- vale hasta que Gerencia la apruebe (20270102100000).
    select x.codigo, a.moneda,
           public.parte_de_unidad(a.monto, a.unidades, x.unidad) as monto,
           a.incluye_igv, (coalesce(a.aprobada_en, c.creado_en) at time zone 'America/Lima')::date as fecha
      from public.cotizaciones_pdf c
      cross join lateral public.cotizacion_lo_aprobado(c.id) a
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
     where c.estado::text <> 'ANULADA' and a.monto is not null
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
    -- El presupuesto que Gerencia o Administración fijó a mano en la OT manda sobre
    -- el de la hoja, en el código con que se costea esa OT: el de una garantía o un
    -- mantenimiento va al de su número y no se suma al de la unidad fabricada. Con
    -- varias OT en el mismo código, la suma.
    select k.codigo, sum(k.monto_pen)::numeric as monto
      from (select public.codigo_de_costeo_de_la_ot(o.tipo_trabajo::text, o.numero, u.codigo_interno) as codigo, p.monto_pen
              from public.ot_presupuestos p
              join public.ordenes_trabajo o on o.id = p.orden_id
              left join public.unidades u on u.id = o.unidad_id
             where p.monto_pen is not null and o.estado::text <> 'ANULADA') k
     where k.codigo is not null and (v_codigo is null or k.codigo = v_codigo)
     group by k.codigo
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
comment on function public.codigos_internos_costo_calculado(text) is
  'El costo completo de cada código interno (o de uno) en soles, con lo que falta para que esté completo, el precio que Gerencia aprobó en su cotización, sin IGV (no el de una corrección por revisar o rechazada), el margen (solo con costo), el presupuesto (el fijado a mano en las OT que se costean con el código o el de la hoja) con su semáforo, la fecha del acta de entrega más reciente de las OT que van por el código (no las de garantía ni mantenimiento, que van por el número de su OT) y el cierre vigente. Sin pedir permiso: la llaman codigos_internos_costo y cerrar_costeo_codigo.';

-- 5. Facturación lee el mismo precio aprobado ---------------------------------------------------------
-- El IGV es el último que se confirmó hasta la versión aprobada (`ultimo_igv`), como lo leen
-- `facturacion_pendientes` y el recorrido: así la bandeja y su cuenta dicen lo mismo.
CREATE OR REPLACE FUNCTION public.codigo_interno_lo_vendido(p_codigo text)
 RETURNS TABLE(cotizacion_id uuid, numero text, moneda text, monto_venta numeric, incluye_igv boolean, facturas integer, facturado_en_su_moneda numeric, en_otra_moneda boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
declare
  v_codigo constant text := public.normalizar_codigo_interno(p_codigo);
begin
  if not (public.es_admin() or public.tiene_permiso('contabilidad.facturar') or public.tiene_permiso('cotizaciones.ver_aprobadas')) then
    raise exception 'No tienes permiso para ver las cotizaciones aprobadas.' using errcode = 'insufficient_privilege';
  end if;
  if v_codigo is null then
    return;
  end if;

  return query
  select c.id, c.numero::text, a.moneda,
         case when a.unidades = 1 or a.monto is null then a.monto
              else public.parte_de_unidad(
                     case when a.ultimo_igv = false then round(a.monto * 1.18, 2) else a.monto end,
                     a.unidades, ot.unidad) end,
         case when a.unidades > 1 and a.ultimo_igv = false then true else a.ultimo_igv end,
         coalesce(fx.facturas, 0), coalesce(fx.en_su_moneda, 0), coalesce(fx.otra, false)
    from public.cotizaciones_pdf c
    -- Lo que Gerencia aprobó: el precio de una corrección no vale hasta que la apruebe.
    cross join lateral public.cotizacion_lo_aprobado(c.id) a
    -- La unidad de la cotización que lleva este código: la de su OT vigente.
    join lateral (
      select coalesce(o.numero_de_unidad, 1) as unidad
        from public.ordenes_trabajo o
        join public.unidades u on u.id = o.unidad_id
       where o.cotizacion_pdf_id = c.id and o.estado <> 'ANULADA'
         and public.normalizar_codigo_interno(u.codigo_interno) = v_codigo
       order by o.creado_en desc
       limit 1) ot on true
    left join lateral (
      select count(*)::integer as facturas,
             sum(p.monto) filter (where f.moneda::text = a.moneda)::numeric as en_su_moneda,
             bool_or(f.moneda::text <> a.moneda) as otra
        from public.facturas_venta_unidades p
        join public.facturas_venta f on f.id = p.factura_id
       where f.cotizacion_pdf_id = c.id and f.anulada_en is null
         and p.numero_de_unidad = ot.unidad) fx on true
   where c.estado::text <> 'ANULADA'
   order by c.creado_en;
end;
$function$;
comment on function public.codigo_interno_lo_vendido(text) is
  'Lo vendido y lo facturado de cada cotización aprobada de un código: la parte de la unidad que lleva ese código, del precio que Gerencia aprobó (no el de una corrección por revisar o rechazada), y lo facturado de esa unidad. Sin tope. La misma puerta que cotizaciones_para_facturar. Plan 12, entrega 12.3; por unidad desde la 20261126998000; con lo aprobado desde la 20270102100000.';

-- 6. La bandeja de Facturación ------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.cotizaciones_para_facturar()
 RETURNS TABLE(cotizacion_id uuid, numero text, codigo_interno text, cliente_id uuid, cliente text, cliente_documento text, cliente_direccion text, carroceria text, moneda text, monto_venta numeric, incluye_igv boolean, en_correccion boolean, aprobada_en timestamp with time zone, archivo_ruta text, archivo_mime text, archivo_nombre text, facturas integer, facturado numeric, cobrado numeric, facturado_otra_moneda numeric, cobrado_otra_moneda numeric)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not (public.es_admin() or public.tiene_permiso('contabilidad.facturar') or public.tiene_permiso('cotizaciones.ver_aprobadas')) then
    raise exception 'No tienes permiso para ver las cotizaciones aprobadas.' using errcode = 'insufficient_privilege';
  end if;
  return query
    select c.id, c.numero, public.codigo_interno_de_cotizacion(c.id), c.cliente_id, cl.razon_social,
           case when cl.id is null then null else cl.tipo_documento::text || ' ' || cl.numero_documento end,
           nullif(concat_ws(', ', nullif(btrim(cl.direccion_fiscal), ''), nullif(btrim(cl.distrito), ''),
                            nullif(btrim(cl.provincia), ''), nullif(btrim(cl.departamento), '')), ''),
           tc.nombre, a.moneda, a.monto, a.ultimo_igv,
           c.estado::text <> 'APROBADA', a.aprobada_en,
           coalesce(case when c.estado::text = 'APROBADA' then c.ruta_storage end, va.ruta_storage),
           coalesce(case when c.estado::text = 'APROBADA' then c.mime_type end, va.mime_type),
           coalesce(case when c.estado::text = 'APROBADA' then c.nombre_archivo end, va.nombre_archivo),
           coalesce(fx.facturas, 0), coalesce(fx.facturado, 0), coalesce(fx.cobrado, 0),
           coalesce(fx.facturado_otra, 0), coalesce(fx.cobrado_otra, 0)
      from public.cotizaciones_pdf c
      -- Lo que Gerencia aprobó: el precio de una corrección no vale hasta que la apruebe.
      cross join lateral public.cotizacion_lo_aprobado(c.id) a
      left join public.clientes cl on cl.id = c.cliente_id
      left join lateral (
        select v.ruta_storage, v.mime_type, v.nombre_archivo, v.tipo_carroceria_id from public.cotizaciones_pdf_versiones v
         where v.cotizacion_id = c.id and v.estado_al_archivar = 'APROBADA'
         order by v.version desc limit 1) va on true
      left join public.tipos_carroceria tc
        on tc.id = coalesce(case when c.estado <> 'APROBADA' then va.tipo_carroceria_id end, c.tipo_carroceria_id)
      left join lateral (
        select count(*)::integer as facturas,
               sum(f.total) filter (where f.moneda::text = coalesce(a.moneda, 'PEN'))::numeric as facturado,
               sum(f.cobrado) filter (where f.moneda::text = coalesce(a.moneda, 'PEN'))::numeric as cobrado,
               sum(f.total) filter (where f.moneda::text <> coalesce(a.moneda, 'PEN'))::numeric as facturado_otra,
               sum(f.cobrado) filter (where f.moneda::text <> coalesce(a.moneda, 'PEN'))::numeric as cobrado_otra
          from (select f.moneda, f.total,
                       (select coalesce(sum(b.monto), 0) from public.cobros_factura_venta b
                         where b.factura_id = f.id and b.anulado_en is null) as cobrado
                  from public.facturas_venta f
                 where f.cotizacion_pdf_id = c.id and f.anulada_en is null) f) fx on true
     where c.estado::text <> 'ANULADA'
       -- La archivada no espera factura (20261210600000).
       and c.archivada_en is null
       -- La venta cerrada (todas sus OT pasaron a otro comprador, 20261126988000)
       -- no se factura: sin facturas, no sale. Con alguna, sigue para cobrarla.
       and not (coalesce(fx.facturas, 0) = 0
                and not exists (select 1 from public.ordenes_trabajo t where t.cotizacion_pdf_id = c.id and t.estado <> 'ANULADA')
                and cardinality(public.ordenes_que_salieron_de_la_cotizacion(c.id, null)) >= coalesce(c.cantidad_unidades, 1))
     order by a.aprobada_en desc nulls last
     limit 300;
end;
$function$;
comment on function public.cotizaciones_para_facturar() is
  'Las cotizaciones aprobadas con su código interno, su cliente y su archivo, y lo facturado y cobrado sin las anuladas: `facturado` y `cobrado` en la moneda de la cotización, y lo de la otra moneda aparte, sin sumarlo (20261126960000). La venta cerrada, cuya OT pasó a otro comprador, queda fuera si no tiene facturas (20261126988000), y la archivada también (20261210600000). Con una corrección por revisar o rechazada (en_correccion), el precio, la moneda, el IGV, la carrocería, el archivo y la fecha son los de la versión que Gerencia aprobó (20270102100000). Las 300 más nuevas. La leen Contabilidad, Tesorería, Gerencia y Administración.';

-- 7. Lo de cada unidad --------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.facturacion_por_unidad(p_ids uuid[])
 RETURNS TABLE(cotizacion uuid, unidades integer, numero_de_unidad integer, codigo_interno text, desde timestamp with time zone, dias integer, parte numeric, facturas integer, facturado numeric, cobrado numeric, facturado_otra_moneda numeric, cobrado_otra_moneda numeric, ot_numero text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER ROWS 100
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
begin
  if not (public.es_admin() or public.tiene_permiso('contabilidad.facturar') or public.tiene_permiso('cotizaciones.ver_aprobadas')) then
    raise exception 'No tienes permiso para ver las cotizaciones aprobadas.' using errcode = 'insufficient_privilege';
  end if;
  if p_ids is null or cardinality(p_ids) = 0 then
    return;
  end if;
  if cardinality(p_ids) > 500 then
    raise exception 'Pide lo que falta facturar de hasta 500 cotizaciones a la vez.' using errcode = 'check_violation';
  end if;

  return query
  with cot as (
    -- Lo que Gerencia aprobó: el precio de una corrección no vale hasta que la apruebe.
    select c.id, a.unidades, coalesce(a.moneda, 'PEN') as moneda,
           case when a.monto is null then null
                when a.ultimo_igv = false then round(a.monto * 1.18, 2)
                else a.monto end as total
      from public.cotizaciones_pdf c
      cross join lateral public.cotizacion_lo_aprobado(c.id) a
     where c.id = any(p_ids)
       and c.estado::text <> 'ANULADA'
  ),
  -- Lo facturado vigente de cada unidad, por moneda.
  partes as (
    select p.cotizacion_pdf_id as cot, p.numero_de_unidad as unidad, p.moneda::text as moneda,
           count(*)::integer as facturas, sum(p.monto)::numeric as facturado, sum(p.cobrado)::numeric as cobrado
      from public.v_facturas_venta_por_unidad p
     where p.cotizacion_pdf_id = any(p_ids) and p.anulada_en is null
     group by p.cotizacion_pdf_id, p.numero_de_unidad, p.moneda
  )
  select c.id, c.unidades, k.unidad, ot.codigo, ot.desde, public.dias_en_espera(ot.desde),
         public.parte_de_unidad(c.total, c.unidades, k.unidad),
         coalesce(fx.facturas, 0), coalesce(fx.facturado, 0), coalesce(fx.cobrado, 0),
         coalesce(fx.facturado_otra, 0), coalesce(fx.cobrado_otra, 0), ot.numero
    from cot c
    cross join lateral generate_series(1, c.unidades) as k(unidad)
    left join lateral (
      select x.codigo,
             case when x.codigo is not null
                  then greatest(public.codigo_interno_de_ot_desde(x.id), public.ot_lista_para_facturar_desde(x.id)) end as desde,
             x.numero
        from (select o.id, o.numero::text as numero, o.creado_en,
                     public.normalizar_codigo_interno(u.codigo_interno) as codigo
                from public.ordenes_trabajo o
                left join public.unidades u on u.id = o.unidad_id
               where o.cotizacion_pdf_id = c.id and o.estado <> 'ANULADA'
                 and coalesce(o.numero_de_unidad, 1) = k.unidad) x
       -- La que tiene código antes que la que no, y la más nueva primero.
       order by (x.codigo is null), x.creado_en desc
       limit 1) ot on true
    left join lateral (
      select sum(p.facturas)::integer as facturas,
             sum(p.facturado) filter (where p.moneda = c.moneda) as facturado,
             sum(p.cobrado) filter (where p.moneda = c.moneda) as cobrado,
             sum(p.facturado) filter (where p.moneda <> c.moneda) as facturado_otra,
             sum(p.cobrado) filter (where p.moneda <> c.moneda) as cobrado_otra
        from partes p
       where p.cot = c.id and p.unidad = k.unidad) fx on true
   order by c.id, k.unidad;
end;
$function$;
comment on function public.facturacion_por_unidad(uuid[]) is
  'Cada unidad de las cotizaciones aprobadas: el número de su OT vigente (aunque su unidad no tenga código), el código interno y desde cuándo espera la factura (nulos sin código), su parte del total que Gerencia aprobó, con IGV, y lo facturado y cobrado (migraciones 20261126998000, 20261127010000 y 20270102100000).';

-- 8. El estado de cuenta de los contratistas: la OT del código, no la de su garantía -------------------
CREATE OR REPLACE FUNCTION public.estado_de_cuenta_contratistas(p_corte date)
 RETURNS TABLE(subcontrato_id uuid, numero text, subcontratista_id uuid, subcontratista text, codigo_interno text, ot text, cliente text, descripcion text, moneda text, monto numeric, estado text, avance_antes numeric, avance_corte numeric, ultimo_reporte date, pagado_antes numeric, pagado_semana numeric)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
declare
  v_antes date := p_corte - 7;
begin
  -- Lo ve quien ve los subcontratos (Administración, Tesorería, Gerencia) o lleva
  -- los de mano de obra (RR. HH.), como la política de la tabla.
  if not (public.puede_ver_subcontratos() or public.tiene_permiso('subcontratos.mano_obra')) then
    raise exception 'No tiene el permiso para ver el estado de cuenta de los contratistas'
      using errcode = 'insufficient_privilege';
  end if;
  if p_corte is null then
    raise exception 'Indica la fecha de corte del estado de cuenta.';
  end if;

  return query
  with suyos as (
    select s.id, s.numero, s.subcontratista_id, s.codigo_interno, s.descripcion, s.moneda, s.monto, s.estado,
           public.normalizar_codigo_interno(s.codigo_interno) as codigo,
           case when s.estado = 'TERMINADO' then (s.terminado_en at time zone 'America/Lima')::date end as terminado
      from public.subcontratos s
     where s.tipo = 'MANO_OBRA' and s.estado <> 'ANULADO'
       -- Desde su inicio pactado, o desde que se registró: como en el costeo del código.
       -- O antes, si el trabajo ya empezó de hecho: el supervisor marcó su inicio
       -- real, Producción reportó avance, se le facturó o se le pagó un adelanto.
       and (coalesce(s.fecha_inicio, (s.creado_en at time zone 'America/Lima')::date) <= p_corte
            or s.inicio_real <= p_corte
            or exists (select 1 from public.recibos_honorarios r
                        where r.subcontrato_id = s.id and r.anulado_en is null
                          and (r.fecha_emision <= p_corte
                               or exists (select 1 from public.pagos_recibo_honorarios p
                                           where p.recibo_id = r.id and p.anulado_en is null and p.fecha_pago <= p_corte)))
            or exists (select 1 from public.codigo_actividades a
                         join public.reporte_diario_trabajos t on t.actividad_id = a.id
                         join public.reportes_diarios rd on rd.id = t.reporte_id and rd.anulado_en is null
                        where a.subcontrato_id = s.id and rd.fecha <= p_corte))
  ), facturado as (
    -- Lo facturado con recibos vigentes: el total, y lo emitido hasta el corte.
    select r.subcontrato_id, sum(r.monto_bruto) as total,
           coalesce(sum(r.monto_bruto) filter (where r.fecha_emision <= p_corte), 0) as al_corte
      from public.recibos_honorarios r
     where r.anulado_en is null and r.subcontrato_id in (select id from suyos)
     group by r.subcontrato_id
  ), costo as (
    -- El costo total, como en el costeo del código (migración 20261210610000):
    -- vigente, lo pactado, o lo facturado si lo pasa; terminado, lo facturado.
    -- Así el que terminó con un descuento no queda debiendo para siempre, y el
    -- adicional no sale como sobregiro.
    select s.id,
           case when s.terminado <= p_corte then coalesce(f.total, 0)
                else greatest(s.monto, coalesce(f.al_corte, 0)) end as monto
      from suyos s left join facturado f on f.subcontrato_id = s.id
  ), pagados as (
    -- Un recibo cuenta pagado el día de su primer pago vigente.
    select r.subcontrato_id, r.monto_bruto, min(p.fecha_pago) as fecha_pago
      from public.recibos_honorarios r
      join public.pagos_recibo_honorarios p on p.recibo_id = r.id and p.anulado_en is null
     where r.anulado_en is null and r.subcontrato_id in (select id from suyos)
     group by r.id, r.subcontrato_id, r.monto_bruto
  ), por_pago as (
    select g.subcontrato_id,
           coalesce(sum(g.monto_bruto) filter (where g.fecha_pago <= v_antes), 0) as antes,
           coalesce(sum(g.monto_bruto) filter (where g.fecha_pago > v_antes and g.fecha_pago <= p_corte), 0) as semana
      from pagados g group by g.subcontrato_id
  ), reportado as (
    -- Lo que Producción reportó de cada actividad del subcontrato, como lo lee el
    -- avance del código (codigo_interno_actividades_estado): el último de cada día.
    select a.subcontrato_id, a.id as actividad_id, t.avance, r.fecha, coalesce(r.ubicado_en, r.creado_en) as creado_en, t.orden
      from public.reporte_diario_trabajos t
      join public.reportes_diarios r on r.id = t.reporte_id and r.anulado_en is null
      join public.codigo_actividades a on a.id = t.actividad_id
     where a.subcontrato_id in (select id from suyos)
  ), al_corte as (
    select distinct on (x.subcontrato_id, x.actividad_id) x.subcontrato_id, x.avance, x.fecha
      from reportado x where x.fecha <= p_corte
     order by x.subcontrato_id, x.actividad_id, x.fecha desc, x.avance desc, x.creado_en desc, x.orden
  ), al_antes as (
    select distinct on (x.subcontrato_id, x.actividad_id) x.subcontrato_id, x.avance
      from reportado x where x.fecha <= v_antes
     order by x.subcontrato_id, x.actividad_id, x.fecha desc, x.avance desc, x.creado_en desc, x.orden
  ), av_corte as (
    select c.subcontrato_id, round(avg(c.avance), 2) as avance, max(c.fecha) as ultima from al_corte c group by c.subcontrato_id
  ), av_antes as (
    select a.subcontrato_id, round(avg(a.avance), 2) as avance from al_antes a group by a.subcontrato_id
  ), codigos as (
    select distinct s.codigo from suyos s where s.codigo is not null
  ), ot as (
    -- La OT vigente que se costea con el código, la más reciente: la garantía y el
    -- mantenimiento de la unidad van por su número, no por el código de la unidad.
    -- Se lee aquí y no con codigo_interno_documentos, que exige
    -- codigos_internos.ver: RR. HH. no lo tiene, y la función entera le caía
    -- (skill esquema › Trampas).
    select distinct on (k.codigo) k.codigo, k.id, k.numero
      from (select public.codigo_de_costeo_de_la_ot(o.tipo_trabajo::text, o.numero, u.codigo_interno) as codigo,
                   o.id, o.numero::text as numero, o.fecha_registro, o.creado_en
              from public.ordenes_trabajo o
              left join public.unidades u on u.id = o.unidad_id
             where o.estado <> 'ANULADA') k
      join codigos c on c.codigo = k.codigo
     order by k.codigo, k.fecha_registro desc, k.creado_en desc
  )
  select s.id, s.numero::text, s.subcontratista_id, sc.nombre::text, s.codigo_interno::text, ot.numero, cl.razon_social::text,
         s.descripcion::text, s.moneda::text, k.monto, s.estado::text,
         -- Terminado ese día o antes, va al 100 %; si terminó después, por lo reportado.
         case when s.terminado <= v_antes then 100 else aa.avance end,
         case when s.terminado <= p_corte then 100 else ac.avance end,
         ac.ultima,
         coalesce(pp.antes, 0), coalesce(pp.semana, 0)
    from suyos s
    join public.subcontratistas sc on sc.id = s.subcontratista_id
    join costo k on k.id = s.id
    left join por_pago pp on pp.subcontrato_id = s.id
    left join av_corte ac on ac.subcontrato_id = s.id
    left join av_antes aa on aa.subcontrato_id = s.id
    left join ot on ot.codigo = s.codigo
    left join public.ordenes_trabajo o on o.id = ot.id
    -- Sin una OT que se costee con el código (la unidad solo tiene su garantía o su
    -- mantenimiento), el cliente es el de la unidad.
    left join public.unidades un on o.id is null and un.codigo_interno is not null
                                and public.normalizar_codigo_interno(un.codigo_interno) = s.codigo
    left join public.clientes cl on cl.id = coalesce(o.cliente_id, un.cliente_id)
   where s.terminado is null or s.terminado > v_antes
      or coalesce(pp.semana, 0) > 0
      or k.monto > coalesce(pp.antes, 0) + coalesce(pp.semana, 0)
   order by sc.nombre, s.subcontratista_id, s.numero;
end;
$function$;
comment on function public.estado_de_cuenta_contratistas(date) is
  'El estado de cuenta de los contratistas de mano de obra a una fecha de corte (el Excel de Subcontratos): el costo total (lo pactado, o lo facturado si lo pasa; terminado, lo facturado), el avance del reporte diario en el corte y siete días antes, y lo pagado en bruto antes y en la semana del corte. La OT es la que se costea con el código del subcontrato: la de fabricación, por el de su unidad; la garantía y el mantenimiento, por su número; sin una OT así, va vacía y el cliente es el de la unidad (20270102100000).';

-- 9. El IGV que se confirma con una corrección abierta ------------------------------------------------
-- El expediente de la OT pregunta por el precio que Gerencia aprobó. Con una corrección abierta, la
-- respuesta se guardaba en la corrección y pisaba lo que Ventas había dicho de ella.
CREATE OR REPLACE FUNCTION public.confirmar_igv_cotizacion(p_cotizacion uuid, p_incluye_igv boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_version integer;
  v_estado  text;
  v_numero  text;
  v_registro uuid;
  v_archivada boolean;
  v_aprobada record;
begin
  if not (public.es_admin()
          or public.tiene_permiso('cotizaciones.crear')
          or public.tiene_permiso('cotizaciones.revisar')
          or public.tiene_permiso('cotizaciones.liberar_tesoreria')) then
    raise exception 'No tienes permiso para confirmar si el precio de la cotización incluye IGV.'
      using errcode = 'insufficient_privilege';
  end if;
  if p_incluye_igv is null then
    raise exception 'Indica si el precio de la cotización incluye IGV o no.';
  end if;

  select c.version, c.estado::text, c.numero, c.registrado_por, c.archivada_en is not null
    into v_version, v_estado, v_numero, v_registro, v_archivada
    from public.cotizaciones_pdf c where c.id = p_cotizacion;
  if not found then
    raise exception 'La cotización no existe.';
  end if;
  if v_estado = 'ANULADA' then
    raise exception 'La cotización % está anulada: su precio ya no se usa.', v_numero;
  end if;

  -- Con una corrección por revisar o rechazada, el IGV de la corrección lo dice
  -- quien la sube, que es quien registró la cotización. Los demás contestan por el
  -- precio que Gerencia aprobó, el que ven en el expediente: va a esa versión, si
  -- le faltaba, y no toca la corrección. El administrador puede ser los dos:
  -- contesta por la corrección mientras ella no tenga el suyo.
  if v_estado <> 'APROBADA'
     and v_registro is distinct from public.usuario_actual()
     and not (public.es_admin()
              and not exists (select 1 from public.cotizaciones_pdf_igv i
                               where i.cotizacion_id = p_cotizacion and i.version = v_version)) then
    select v.id, v.incluye_igv into v_aprobada
      from public.cotizaciones_pdf_versiones v
     where v.cotizacion_id = p_cotizacion and v.estado_al_archivar = 'APROBADA'
     order by v.version desc
     limit 1;
    if found then
      if v_aprobada.incluye_igv is null then
        if v_archivada then
          raise exception 'La cotización % está archivada: desarchívala antes de confirmar su IGV.', v_numero
            using errcode = 'check_violation';
        end if;
        update public.cotizaciones_pdf_versiones set incluye_igv = p_incluye_igv where id = v_aprobada.id;
      elsif v_aprobada.incluye_igv <> p_incluye_igv then
        raise exception 'El precio aprobado de la cotización % ya está confirmado como «%». Recarga la pantalla.',
          v_numero, case when v_aprobada.incluye_igv then 'incluye IGV' else 'sin IGV' end
          using errcode = 'check_violation';
      end if;
      return;
    end if;
  end if;

  insert into public.cotizaciones_pdf_igv (cotizacion_id, version, incluye_igv, confirmado_por, confirmado_en)
  values (p_cotizacion, v_version, p_incluye_igv, public.usuario_actual(), now())
  on conflict (cotizacion_id) do update
    set version = excluded.version,
        incluye_igv = excluded.incluye_igv,
        confirmado_por = excluded.confirmado_por,
        confirmado_en = excluded.confirmado_en;
end;
$function$;
comment on function public.confirmar_igv_cotizacion(uuid, boolean) is
  'Anota si el precio de una cotización trae IGV, para la versión vigente. Con una corrección por revisar o rechazada, quien la registró contesta por la corrección; los demás (Gerencia, Administración), por la última versión aprobada, si le faltaba (20270102100000). Lo pide el alta de la cotización, su corrección y el expediente de la OT.';

-- 10. «De la cotización al cobro»: las unidades que Gerencia aprobó -----------------------------------
CREATE OR REPLACE FUNCTION public.codigo_interno_recorrido(p_codigo text)
 RETURNS TABLE(cotizacion_id uuid, cotizacion_numero text, cotizacion_estado text, cotizacion_fecha date, cotizaciones integer, ot_id uuid, ot_numero text, ot_estado text, ot_tipo text, ot_del_taller boolean, ot_entregada_el date, ordenes integer, cotizacion_unidad integer, cotizacion_unidades integer)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
declare
  v_codigo constant text := public.normalizar_codigo_interno(p_codigo);
begin
  perform public.exigir_permiso('codigos_internos.ver');
  if v_codigo is null then
    return;
  end if;

  return query
  with ot as (
    select o.id, o.numero::text as numero, o.estado::text as estado, o.tipo_trabajo::text as tipo,
           o.abierta_en_taller, o.cotizacion_pdf_id, o.creado_en, coalesce(o.numero_de_unidad, 1)::integer as unidad
      from public.ordenes_trabajo o
      join public.unidades u on u.id = o.unidad_id
     where public.normalizar_codigo_interno(u.codigo_interno) = v_codigo
       and o.estado::text <> 'ANULADA'
  ), cot as (
    -- Las cotizaciones del código. La de una unidad, con la regla del costeo: su
    -- OT no anulada más reciente es de este código. La de varias unidades es de
    -- cada uno de sus códigos: basta que una OT vigente suya lo lleve, y esa OT
    -- dice qué unidad es.
    select c.id, c.numero::text as numero, c.estado::text as estado,
           (c.creado_en at time zone 'America/Lima')::date as fecha,
           public.cotizacion_fue_aprobada(c.id) as aprobada, c.creado_en,
           case when n.unidades > 1 then
             (select o.unidad from ot o where o.cotizacion_pdf_id = c.id order by o.creado_en desc limit 1) end as unidad,
           n.unidades
      from public.cotizaciones_pdf c
      -- Las que Gerencia aprobó, como en «Factura y cobro»: las de una corrección no valen todavía.
      left join lateral public.cotizacion_lo_aprobado(c.id) a on true
      cross join lateral (select coalesce(a.unidades, c.cantidad_unidades::integer) as unidades) n
     where c.id in (select cotizacion_pdf_id from ot where cotizacion_pdf_id is not null)
       and c.estado::text <> 'ANULADA'
       and (n.unidades > 1 or public.codigo_interno_de_cotizacion(c.id) = v_codigo)
  ), la_cot as (
    select * from cot order by aprobada desc, creado_en desc limit 1
  ), la_ot as (
    select o.* from ot o
     order by (o.cotizacion_pdf_id is not distinct from (select id from la_cot)) desc,
              (o.tipo = 'GARANTIA') asc,
              o.creado_en desc
     limit 1
  )
  select k.id, k.numero, k.estado, k.fecha, (select count(*)::integer from cot),
         o.id, o.numero, o.estado, o.tipo, o.abierta_en_taller,
         (select max(e.fecha_entrega) from public.ot_entregas e where e.orden_id = o.id),
         (select count(*)::integer from ot),
         k.unidad, case when k.unidades > 1 then k.unidades end
    from (select 1) x
    left join la_cot k on true
    left join la_ot o on true;
end;
$function$;
comment on function public.codigo_interno_recorrido(text) is
  'La cotización y la OT que cuentan la historia del código, elegidas con la regla del costeo; de la cotización de varias unidades, qué unidad es este código (cotizacion_unidad de cotizacion_unidades), de las que Gerencia aprobó. Lo lee quien ve los códigos internos. Migraciones 20261126640000, 20261126998900 y 20270102100000.';

-- 11. Lo devuelto al proveedor, en el IGV de la boleta de una parte ----------------------------------
CREATE OR REPLACE FUNCTION public.codigo_interno_lineas_igv_de_parte(p_codigo text)
 RETURNS TABLE(codigo text, fuente text, fecha date, concepto text, detalle text, cantidad numeric, unidad text, horas numeric, precio_unitario numeric, moneda text, monto numeric, sin_precio integer, documento text, referencia_id uuid)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
begin
  return query
  with parte as (
    -- El IGV que la boleta trae dentro: la tasa es la misma de total_orden_compra.
    select b.id, b.numero_documento, b.fecha_emision, b.orden_compra_id,
           b.monto_de_la_parte - round(b.monto_de_la_parte / 1.18, 2) as igv
      from public.documentos_compra_material b
      join public.ordenes_compra_materiales c on c.id = b.orden_compra_id
     where b.monto_de_la_parte is not null and b.parte_trae_igv and b.anulado_en is null
       and c.con_factura and c.aprobacion not in ('RECHAZADA', 'ANULADA')
  ), porcion as (
    select rl.orden_compra_detalle_id as detalle_id, public.normalizar_codigo_interno(rq.codigo_interno) as codigo,
           sum(greatest(rl.cantidad - coalesce(rl.cantidad_en_stock, 0), 0))::numeric as falta,
           -- Si algo volvió al proveedor y no se repone, lo que le quedó a cada insumo (20270102100000).
           sum(coalesce(q.quedo, greatest(rl.cantidad - coalesce(rl.cantidad_en_stock, 0), 0)))::numeric as quedo
      from public.requerimiento_lineas rl
      join public.requerimientos rq on rq.id = rl.requerimiento_id
      left join public.insumos_que_quedan_tras_devolver() q on q.linea_id = rl.id
     where rl.orden_compra_detalle_id is not null
     group by 1, 2
  ), reparto as (
    select p.detalle_id, p.codigo,
           coalesce(p.quedo / nullif(sum(p.quedo) over (partition by p.detalle_id), 0),
                    p.falta / nullif(sum(p.falta) over (partition by p.detalle_id), 0),
                    1.0 / count(*) over (partition by p.detalle_id))::numeric as parte
      from porcion p
  ), linea as (
    -- Lo de la OC que va a cada código, y lo de toda la OC, con los mismos precios.
    select x.id, x.numero_documento, x.fecha_emision, x.igv, c.moneda,
           public.nombre_de_oc(c.numero, c.referencia) as compra,
           coalesce(r.codigo, public.normalizar_codigo_interno(c.codigo_interno)) as codigo,
           sum(d.cantidad * d.precio_unitario * coalesce(r.parte, 1))::numeric as pedido,
           sum(sum(d.cantidad * d.precio_unitario * coalesce(r.parte, 1))) over (partition by x.id)::numeric as pedido_en_todo,
           sum((d.cantidad - coalesce(v.cantidad, 0)) * d.precio_unitario * coalesce(r.parte, 1))::numeric as quedo,
           sum(sum((d.cantidad - coalesce(v.cantidad, 0)) * d.precio_unitario * coalesce(r.parte, 1)))
             over (partition by x.id)::numeric as quedo_en_todo
      from parte x
      join public.ordenes_compra_materiales c on c.id = x.orden_compra_id
      join public.orden_compra_material_detalles d on d.orden_compra_id = c.id and d.precio_unitario is not null
      left join reparto r on r.detalle_id = d.id
      left join public.compras_devueltas_sin_reponer() v on v.detalle_id = d.id
     where x.igv > 0
     group by x.id, x.numero_documento, x.fecha_emision, x.igv, c.moneda, c.id, c.numero, c.referencia,
              coalesce(r.codigo, public.normalizar_codigo_interno(c.codigo_interno))
  ), repartido as (
    -- El IGV ya se pagó y no se recupera: se reparte entero entre lo que quedó de la OC,
    -- sin lo devuelto que no se repone. Si volvió todo, va a los códigos que sigan en la OC.
    select l.*, case when l.quedo_en_todo > 0 then l.quedo else l.pedido end as importe,
           case when l.quedo_en_todo > 0 then l.quedo_en_todo else l.pedido_en_todo end as base,
           l.quedo_en_todo > 0 and l.quedo_en_todo < l.pedido_en_todo as con_devuelto
      from linea l
  )
  select l.codigo, 'MATERIALES'::text, l.fecha_emision,
         ('IGV de la boleta ' || l.numero_documento || ' (una parte)')::text,
         ('Pagó IGV que no se recupera: '
          || case when l.importe >= l.base then 'todo va a este código'
                  else trim(trailing '.' from to_char(round(l.importe / l.base * 100, 2), 'FM990.99'))
                       || ' % va a este código, lo de la OC que es suyo'
                       || case when l.con_devuelto then ', sin lo devuelto al proveedor' else '' end end)::text,
         1::numeric, null::text, null::numeric,
         round(l.igv * l.importe / l.base, 2), l.moneda::text, round(l.igv * l.importe / l.base, 2),
         0, l.compra::text, l.id
    from repartido l
   where l.codigo is not null and l.importe > 0 and l.base > 0
     and (public.normalizar_codigo_interno(p_codigo) is null or l.codigo = public.normalizar_codigo_interno(p_codigo));
end;
$function$;
comment on function public.codigo_interno_lineas_igv_de_parte(text) is
  'El IGV de la boleta de una parte de la OC, repartido entero entre los códigos según lo que les quedó de la OC, sin contar lo devuelto al proveedor que no se repone (20270102100000). La llama codigo_interno_lineas, no la gente.';

-- 12. Y en el descuento de una nota de crédito --------------------------------------------------------
CREATE OR REPLACE FUNCTION public.codigo_interno_lineas_nota_credito(p_codigo text)
 RETURNS TABLE(codigo text, fuente text, fecha date, concepto text, detalle text, cantidad numeric, unidad text, horas numeric, precio_unitario numeric, moneda text, monto numeric, sin_precio integer, documento text, referencia_id uuid)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
begin
  return query
  with nota as (
    select n.id, n.numero, n.fecha_emision, n.monto, a.numero_documento, a.moneda, a.total,
           public.compras_de_la_factura(a) as compras,
           -- Con las OC en otra moneda no se comparan: va sobre el total de la factura.
           greatest(a.total, coalesce((select case when bool_and(c.moneda = a.moneda) then sum(public.total_orden_compra(c.id)) end
                                         from public.ordenes_compra_materiales c
                                        where c.id = any (public.compras_de_la_factura(a))
                                          and c.aprobacion not in ('RECHAZADA', 'ANULADA')), 0)) as base
      from public.notas_credito_compra n
      join public.adquisiciones a on a.id = n.adquisicion_id
     where n.tipo = 'DESCUENTO' and n.anulado_en is null and a.estado = 'REGISTRADA' and a.total > 0
  ), porcion as (
    select rl.orden_compra_detalle_id as detalle_id, public.normalizar_codigo_interno(rq.codigo_interno) as codigo,
           sum(greatest(rl.cantidad - coalesce(rl.cantidad_en_stock, 0), 0))::numeric as falta,
           -- Si algo volvió al proveedor y no se repone, lo que le quedó a cada insumo (20270102100000).
           sum(coalesce(q.quedo, greatest(rl.cantidad - coalesce(rl.cantidad_en_stock, 0), 0)))::numeric as quedo
      from public.requerimiento_lineas rl
      join public.requerimientos rq on rq.id = rl.requerimiento_id
      left join public.insumos_que_quedan_tras_devolver() q on q.linea_id = rl.id
     where rl.orden_compra_detalle_id is not null
     group by 1, 2
  ), reparto as (
    select p.detalle_id, p.codigo,
           coalesce(p.quedo / nullif(sum(p.quedo) over (partition by p.detalle_id), 0),
                    p.falta / nullif(sum(p.falta) over (partition by p.detalle_id), 0),
                    1.0 / count(*) over (partition by p.detalle_id))::numeric as parte
      from porcion p
  ), linea as (
    select x.id, x.numero, x.fecha_emision, x.monto, x.numero_documento, x.base, c.moneda, public.nombre_de_oc(c.numero, c.referencia) as nombre_oc,
           coalesce(c.numero, c.referencia) as compra,
           coalesce(r.codigo, public.normalizar_codigo_interno(c.codigo_interno)) as codigo,
           sum(d.cantidad * d.precio_unitario * coalesce(r.parte, 1))::numeric as pedido,
           sum(sum(d.cantidad * d.precio_unitario * coalesce(r.parte, 1))) over (partition by x.id, c.id)::numeric as pedido_en_todo,
           sum((d.cantidad - coalesce(v.cantidad, 0)) * d.precio_unitario * coalesce(r.parte, 1))::numeric as quedo,
           sum(sum((d.cantidad - coalesce(v.cantidad, 0)) * d.precio_unitario * coalesce(r.parte, 1)))
             over (partition by x.id, c.id)::numeric as quedo_en_todo
      from nota x
      cross join lateral unnest(x.compras) o(id)
      join public.ordenes_compra_materiales c on c.id = o.id and c.aprobacion not in ('RECHAZADA', 'ANULADA')
      join public.orden_compra_material_detalles d on d.orden_compra_id = c.id and d.precio_unitario is not null
      left join reparto r on r.detalle_id = d.id
      left join public.compras_devueltas_sin_reponer() v on v.detalle_id = d.id
     group by x.id, x.numero, x.fecha_emision, x.monto, x.numero_documento, x.base, c.moneda, c.id, c.numero, c.referencia,
              coalesce(r.codigo, public.normalizar_codigo_interno(c.codigo_interno))
  ), repartido as (
    -- Con algo devuelto que no se repone, lo de toda la OC se reparte entre lo que quedó de
    -- ella: el descuento es dinero que se dejó de pagar y no se pierde con la línea devuelta.
    select l.*, case when l.quedo_en_todo > 0 and l.quedo_en_todo < l.pedido_en_todo
                     then l.pedido_en_todo * l.quedo / l.quedo_en_todo else l.pedido end as importe,
           l.quedo_en_todo > 0 and l.quedo_en_todo < l.pedido_en_todo as con_devuelto
      from linea l
  )
  select l.codigo, 'MATERIALES'::text, l.fecha_emision,
         ('Nota de crédito ' || l.numero || ' (descuento)')::text,
         ('Contra la factura ' || l.numero_documento || ': baja '
          || trim(trailing '.' from to_char(round(l.monto / l.base * 100, 2), 'FM990.99')) || ' % de lo de la '
          || l.nombre_oc || ' que va a este código'
          || case when l.con_devuelto then ', más su parte de lo devuelto al proveedor' else '' end)::text,
         1::numeric, null::text, null::numeric,
         -round(l.importe * l.monto / l.base, 2), l.moneda::text, -round(l.importe * l.monto / l.base, 2),
         0, l.nombre_oc::text, l.id
    from repartido l
   where l.codigo is not null and l.importe > 0
     and (public.normalizar_codigo_interno(p_codigo) is null or l.codigo = public.normalizar_codigo_interno(p_codigo));
end;
$function$;
comment on function public.codigo_interno_lineas_nota_credito(text) is
  'El descuento de una nota de crédito en los códigos de sus OC: lo de cada OC se reparte entero según lo que le quedó a cada código, sin contar lo devuelto al proveedor que no se repone (20270102100000). La llama codigo_interno_lineas, no la gente.';
