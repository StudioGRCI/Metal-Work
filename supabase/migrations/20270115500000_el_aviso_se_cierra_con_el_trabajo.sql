-- =============================================================================
-- EL AVISO SE CIERRA CON EL TRABAJO
-- -----------------------------------------------------------------------------
-- StudioGRCI, 2026-12-23: «valida en otro hilo las notificaciones». El aviso que
-- pide algo («Compra por aprobar», «Factura por cobrar», «Vencida») se quedaba
-- sin leer aunque el trabajo ya estuviera hecho: solo lo quitaba quien lo abría.
-- Gerencia tenía diez compras «por aprobar» ya decididas, y la campana del
-- taller y de la oficina sumaba 464 avisos sin leer que casi nunca decían qué
-- faltaba de verdad. Un contador que no baja con el trabajo deja de mirarse.
--
-- Desde ahora el aviso que pide algo se da por leído solo, para todos los que lo
-- recibieron, cuando lo que pide ya está hecho o ya no se puede hacer (se anuló).
-- No importa quién lo hizo ni desde qué pantalla: la regla mira cómo está el
-- documento, no qué botón se tocó. El aviso que solo cuenta algo («Factura
-- cobrada», «Pedido validado») sigue ahí hasta que la persona lo lee.
--
--   · `cerrar_avisos_cumplidos(tabla, id)` dice, para cada clase de aviso, cuándo
--     su trabajo ya está hecho. No borra nada: pone `leida_en`, como ya hacían
--     `entre_areas_cerrar`, `avisar_pago_por_confirmar` y otras dieciséis.
--   · `trg_avisos_cumplidos`, un disparador propio en cada tabla de donde sale
--     ese estado. No toca ninguna función existente. Sin avisos sin leer de ese
--     documento, sale en una búsqueda por índice. Si el cierre falla, avisa en el
--     registro del servidor y el trabajo de la persona entra igual.
--   · Lo que se deshace vuelve a pedir: la revisión diaria avisa otra vez del
--     plazo que vuelve a correr, y el visto que dejó de hacer falta porque el
--     insumo entraba en el metrado vuelve a salir si deja de entrar.
--   · El aviso nuevo reemplaza al anterior de lo mismo («Vence en 3 días» y
--     después «Vence hoy», «Sigue vencida» cada dos días): los de antes se dan
--     por leídos y queda el último (`familia_del_aviso`).
--   · Al final se ponen al día los avisos que ya estaban cumplidos.
--
-- «Leído» no cuenta lo mismo en los planos: `quien_subio_y_quien_leyo` dice a
-- Diseño quién leyó el plano, así que ahí solo se cierra el de quien lo recibió
-- con su firma en la pantalla de Planos, a él y no a los demás.
--
-- Idempotente. Checks 596 y 598.
-- =============================================================================

-- 1. Qué avisos dicen lo mismo, y el último vale por todos ------------------------------------

create or replace function public.familia_del_aviso(p_tabla text, p_titulo text)
returns text
language sql
immutable
set search_path to 'public'
as $$
  select case p_tabla
    when 'codigo_etapas' then case
      when p_titulo like 'Por vencer: %' or p_titulo like 'Vencida: %' then 'PLAZO'
      when p_titulo like 'Cambió la fecha de %' or p_titulo like 'Fecha para %' then 'FECHA' end
    when 'tiempos_entrega_avisos' then case
      when p_titulo like 'Sigue vencida la entrega: %' or p_titulo ~ '^Siguen vencidas [0-9]+ entregas' then 'ENTREGAS_VENCIDAS'
      when p_titulo like 'Sigue vencida: %' or p_titulo like 'Siguen vencidas: %' then 'ETAPAS_VENCIDAS'
      when p_titulo like 'Resumen de la semana: %' then 'RESUMEN' end
    when 'ordenes_trabajo' then case
      when p_titulo like 'Entrega por vencer: %' or p_titulo like 'Entrega vencida: %' then 'PLAZO'
      when p_titulo like 'El código % pasa la entrega prometida%'
        or p_titulo like 'El código % termina después de la entrega prometida' then 'PASA_LA_ENTREGA'
      when p_titulo like 'La OT % no se pudo poner al día sola' then 'SIN_PONER_AL_DIA' end
    when 'tramites' then case
      when p_titulo like 'Por vencer: %' or p_titulo like 'Venció el trámite %' then 'PLAZO'
      when p_titulo like 'Anulación por aprobar: %' then 'ANULACION' end
    when 'activo_polizas' then case
      when p_titulo like '% por vencer: %' or p_titulo like 'Venció el %' then 'PLAZO' end
    when 'ordenes_tributo' then case
      when p_titulo like 'Vence %' or p_titulo like 'Venció sin pagarse: %' then 'PLAZO' end
    when 'subcontratos' then case
      when p_titulo like 'Costo por aprobar: %' then 'COSTO' end
    when 'planillas_diarias' then case
      when p_titulo like 'Boletas por entregar: %' then 'BOLETAS' end
    when 'ordenes_compra_materiales' then case
      when p_titulo like 'Compra por aprobar: %' then 'APROBAR'
      when p_titulo like 'Recojo programado: %' then 'RECOJO'
      when p_titulo like 'Guía de remisión por emitir: %' or p_titulo like 'Guía de remisión anulada: %' then 'GUIA' end
    when 'requerimientos' then case
      when p_titulo like 'Por autorizar: %' then 'AUTORIZAR' end
    when 'materiales' then case
      when p_titulo like 'Stock bajo: %' then 'STOCK' end
    when 'cotizaciones_pdf' then case
      when p_titulo in ('Cotización por revisar', 'Cotización corregida') then 'REVISAR' end
    when 'ssoma_acciones' then case
      when p_titulo like 'Acción correctiva a tu cargo (%' or p_titulo like 'SSOMA reabrió tu acción correctiva (%'
        or p_titulo like 'Tu acción correctiva (%' then 'A_TU_CARGO' end
  end;
$$;
comment on function public.familia_del_aviso(text, text) is
  'Los avisos de un mismo documento que dicen lo mismo con otra fecha: el último vale por los anteriores. Nulo si el aviso no tiene familia.';
revoke all on function public.familia_del_aviso(text, text) from public, anon, authenticated;

create or replace function public.fn_aviso_reemplaza_al_anterior()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_familia constant text := public.familia_del_aviso(new.origen_tabla, new.titulo);
begin
  if v_familia is null then
    return null;
  end if;
  update public.notificaciones a
     set leida_en = now()
   where a.id in (
     select n.id from public.notificaciones n
      where n.usuario_id = new.usuario_id
        and n.leida_en is null
        and n.id <> new.id
        and n.creado_en <= new.creado_en
        and n.origen_tabla = new.origen_tabla
        and n.origen_id is not distinct from new.origen_id
        and public.familia_del_aviso(n.origen_tabla, n.titulo) = v_familia
        for update skip locked);
  return null;
exception when others then
  raise warning 'No se pudo dar por leído el aviso anterior a «%»: %', new.titulo, sqlerrm;
  return null;
end;
$$;
revoke all on function public.fn_aviso_reemplaza_al_anterior() from public, anon, authenticated;

drop trigger if exists trg_aviso_reemplaza_al_anterior on public.notificaciones;
create trigger trg_aviso_reemplaza_al_anterior
  after insert on public.notificaciones
  for each row execute function public.fn_aviso_reemplaza_al_anterior();

-- 2. Una OC, ¿ya no le debe nada a nadie? -----------------------------------------------------

-- Pagada directo con el pago que la cancela, o por sus facturas registradas, todas sin saldo
-- y entre todas la OC entera: con una factura parcial pagada, falta la siguiente.
create or replace function public.oc_ya_esta_pagada(p_compra uuid)
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $$
  select exists (select 1 from public.pagos_orden_compra p
                  where p.orden_compra_id = p_compra and p.anulado_en is null and p.cancela)
      or (public.compra_facturada_entera(p_compra)
          and exists (select 1 from public.facturas_de_la_compra(p_compra) f)
          and not exists (select 1 from public.facturas_de_la_compra(p_compra) f
                            join public.adquisiciones a on a.id = f.adquisicion_id
                           where a.total > coalesce((select sum(p.monto) from public.pagos_adquisicion p
                                                      where p.adquisicion_id = a.id and p.anulado_en is null), 0)));
$$;
revoke all on function public.oc_ya_esta_pagada(uuid) from public, anon, authenticated;

-- Lo que Almacén le devolvió al proveedor sin reposición y nadie resolvió todavía: ni
-- su nota de crédito, ni el dinero de vuelta que alcance para cubrirlo. Cuenta como
-- `devoluciones_sin_nota_credito`, de una sola OC y sin pedir permiso, y además la de la OC
-- con boleta, que no espera nota: esa pide el reembolso.
create or replace function public.oc_con_devolucion_por_resolver(p_compra uuid)
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $$
  select exists (
    select 1 from public.movimientos_materiales m
      join public.orden_compra_material_detalles d on d.id = m.orden_compra_detalle_id
     where d.orden_compra_id = p_compra and m.tipo = 'DEVOLUCION_PROVEEDOR' and not m.se_repone
       and m.cantidad::numeric > coalesce((select sum(r.cantidad::numeric) from public.movimientos_materiales r
                                            where r.repone_devolucion = m.id), 0)
       and not exists (select 1 from public.notas_credito_compra n where n.devolucion_id = m.id and n.anulado_en is null)
       and not public.devolucion_reembolsada(m.id));
$$;
revoke all on function public.oc_con_devolucion_por_resolver(uuid) from public, anon, authenticated;

-- 3. Cuándo está hecho lo que pide cada aviso -------------------------------------------------

create or replace function public.cerrar_avisos_cumplidos(p_tabla text, p_id uuid)
returns integer
language plpgsql
security definer
set search_path to 'public'
as $$
#variable_conflict use_column
declare
  -- Los títulos (con %) cuyo trabajo ya está hecho, para todos los que los recibieron.
  v_ya text[] := '{}';
  -- Los que ya están hechos solo para quien tiene ese permiso: a los demás les
  -- contaba algo y esperan a que lo lean.
  v_permiso text;
  v_ya_del_permiso text[] := '{}';
  -- Los que se eligen uno por uno: por su fecha o por quién lo recibió.
  v_sueltos uuid[] := '{}';
  v_n integer;
  v_raiz uuid;
  v_fuera boolean;
  v_pagada boolean;
  v_devuelto boolean;
  v_planos boolean;
  v_lista boolean;
  v_acta boolean;
  v_con_ot integer;
  v_comprado boolean;
  v_medido text[];
  t record;
begin
  -- Lo de casi siempre: ese documento no tiene avisos sin leer.
  if p_id is null or not exists (select 1 from public.notificaciones n
                                  where n.origen_id = p_id and n.origen_tabla = p_tabla and n.leida_en is null) then
    return 0;
  end if;

  begin
  case p_tabla

  -- Requerimientos ----------------------------------------------------------------------------
  when 'requerimientos' then
    select * into t from public.requerimientos x where x.id = p_id;
    if not found then return 0; end if;
    -- Todo lo que Almacén no tiene ya va en una OC viva: es la misma cuenta con
    -- que `avance_de_requerimientos` dice «Por comprar» y con que
    -- `emitir_compra_del_requerimiento` dice que ya no falta nada. «Lo estoy
    -- comprando» sin su OC sigue por comprar.
    v_comprado := t.estado in ('LISTO_EN_ALMACEN', 'ENTREGADO', 'ANULADO')
      or not exists (select 1 from public.requerimiento_lineas l
                       left join public.ordenes_compra_materiales c on c.id = l.orden_compra_id
                      where l.requerimiento_id = p_id and coalesce(l.cantidad_en_stock, 0) < l.cantidad
                        and (c.id is null or c.aprobacion in ('RECHAZADA', 'ANULADA')));
    -- Cómo está cada insumo contra el metrado de hoy: Diseño pudo ampliarlo, y lo
    -- que ya entra no espera ningún visto. Medir el RQ cuesta: solo si uno de los
    -- dos avisos que lo miran está sin leer.
    if t.estado not in ('ENTREGADO', 'ANULADO')
       and exists (select 1 from public.notificaciones n
                    where n.origen_id = p_id and n.origen_tabla = p_tabla and n.leida_en is null
                      and (n.titulo like 'Por autorizar: %' or n.titulo like 'No autorizado: %')) then
      select coalesce(array_agg(distinct m.estado), '{}') into v_medido from public.metrado_por_linea(array[p_id]) m;
    end if;
    v_ya := array[
      case when t.estado <> 'PEDIDO' then 'Pedido por validar: %' end,
      case when t.estado <> 'POR_ATENDER' then 'Requerimiento por revisar: %' end,
      case when t.estado <> 'POR_ATENDER' then 'Ya puedes revisar: %' end,
      case when v_comprado then 'Requerimiento por comprar: %' end,
      case when t.estado in ('LISTO_EN_ALMACEN', 'ENTREGADO', 'ANULADO') then 'Por comprar: %' end,
      case when t.estado in ('LISTO_EN_ALMACEN', 'ENTREGADO', 'ANULADO') then 'Por comprar otra vez: %' end,
      case when t.estado in ('LISTO_EN_ALMACEN', 'ENTREGADO', 'ANULADO') then 'Almacén tenía parte: %' end,
      case when t.estado in ('LISTO_EN_ALMACEN', 'ENTREGADO', 'ANULADO') then 'En compra: %' end,
      case when t.estado in ('LISTO_EN_ALMACEN', 'ENTREGADO', 'ANULADO') then 'Ya no está listo: %' end,
      case when t.estado <> 'LISTO_EN_ALMACEN' then 'Listo en almacén: %' end,
      case when t.estado in ('ENTREGADO', 'ANULADO') then 'Llegó a almacén: %' end,
      case when t.estado in ('ENTREGADO', 'ANULADO') then 'Requerimiento corregido: %' end,
      case when t.estado in ('ENTREGADO', 'ANULADO') or not 'POR_AUTORIZAR' = any (v_medido) then 'Por autorizar: %' end,
      -- Sigue mientras quede un insumo rechazado sin corregir ni volver a sustentar.
      case when t.estado in ('ENTREGADO', 'ANULADO') or not 'RECHAZADO' = any (v_medido) then 'No autorizado: %' end,
      case when not exists (select 1 from public.conformidad_salidas c
                             where c.requerimiento_id = p_id and c.atendido_en is null) then 'Llegó incompleto: %' end,
      case when not exists (select 1 from public.conformidad_salidas c
                             where c.requerimiento_id = p_id and c.atendido_en is null) then 'No llegó: %' end
    ];
    -- A quien lo pidió le cuenta que se compra otra vez: espera a que llegue.
    v_permiso := 'compras.crear';
    v_ya_del_permiso := array[case when v_comprado then 'Por comprar otra vez: %' end];

  -- Compras -----------------------------------------------------------------------------------
  when 'ordenes_compra_materiales' then
    select o.*, (select p.posicion from public.programacion_recojo p where p.orden_compra_id = o.id) as posicion
      into t from public.ordenes_compra_materiales o where o.id = p_id;
    if not found then return 0; end if;
    v_pagada := t.anulada_en is not null or t.aprobacion in ('ANULADA', 'RECHAZADA') or public.oc_ya_esta_pagada(p_id);
    v_devuelto := t.anulada_en is not null or not public.oc_con_devolucion_por_resolver(p_id);
    v_ya := array[
      case when t.aprobacion <> 'POR_APROBAR' then 'Compra por aprobar: %' end,
      case when t.anulada_en is not null or t.recibida_en is not null or t.recojo in ('EN_RECOJO', 'RECOGIDO', 'DEJADO')
           then 'Compra aprobada: %' end,
      case when t.anulada_en is not null or t.recojo is distinct from 'POR_RECOGER' or t.posicion is not null
           then 'Programa el recojo: %' end,
      case when t.anulada_en is not null or t.recojo is distinct from 'POR_RECOGER' or t.posicion is not null
           then 'No se pudo recoger: %' end,
      case when t.anulada_en is not null or t.recojo is null or t.recojo = 'DEJADO'
             or (t.recojo = 'POR_RECOGER' and t.posicion is null) then 'Recojo programado: %' end,
      case when t.anulada_en is not null or t.recojo is null or t.recojo = 'DEJADO'
             or (t.recojo = 'POR_RECOGER' and t.posicion is null) then 'Guía de remisión lista: %' end,
      -- La que esperó a Gerencia con el conductor de por medio (20270105100000): hasta que
      -- la recoge o la deja, o hasta que vuelve a esperar.
      case when t.anulada_en is not null or t.aprobacion = 'POR_APROBAR' or t.recojo is distinct from 'POR_RECOGER'
             or t.posicion is null then 'Ya puedes recoger la %' end,
      case when t.anulada_en is not null or t.aprobacion = 'POR_APROBAR' or t.recojo is distinct from 'RECOGIDO'
           then 'Ya puedes dejar la %' end,
      case when t.anulada_en is not null or t.recojo is null or t.recojo = 'DEJADO'
             or exists (select 1 from public.guias_remision_compra g where g.orden_compra_id = p_id and g.anulada_en is null)
           then 'Guía de remisión por emitir: %' end,
      case when t.anulada_en is not null or t.recojo is null or t.recojo = 'DEJADO'
             or exists (select 1 from public.guias_remision_compra g where g.orden_compra_id = p_id and g.anulada_en is null)
           then 'Guía de remisión anulada: %' end,
      case when not exists (select 1 from public.ingresos_pendientes_almacen i
                             where i.orden_compra_id = p_id and i.estado = 'PENDIENTE') then 'Ingreso por validar: %' end,
      case when v_pagada then 'OC de % aprobada: %' end,
      case when v_pagada then 'Falta pagar: %' end,
      case when v_pagada then 'Págala sin lo devuelto: %' end,
      -- Una OC puede tener varias devoluciones: siguen hasta que ninguna espere su nota ni su dinero.
      case when v_devuelto then 'Pide el reembolso: %' end,
      case when v_devuelto then 'Espera la nota de crédito: %' end
    ];

  when 'documentos_compra_material' then
    select d.*, (select coalesce(sum(p.monto), 0) from public.pagos_parte_con_boleta p
                  where p.documento_compra_id = d.id and p.anulado_en is null) as pagado
      into t from public.documentos_compra_material d where d.id = p_id;
    if not found then return 0; end if;
    v_ya := array[
      case when t.anulado_en is not null or t.monto_de_la_parte is null or t.pagado >= t.monto_de_la_parte
           then 'Boleta de una parte por pagar: %' end
    ];

  when 'notas_credito_compra' then
    v_ya := array[
      case when coalesce(public.saldo_de_la_nota_credito(p_id), 0) <= 0 then 'Saldo a favor: %' end
    ];

  -- Servicios ---------------------------------------------------------------------------------
  when 'ordenes_servicio' then
    select * into t from public.ordenes_servicio x where x.id = p_id;
    if not found then return 0; end if;
    v_ya := array[
      case when t.aprobacion <> 'POR_APROBAR' or t.estado = 'ANULADA' then 'Servicio por aprobar: %' end
    ];

  when 'documentos_orden_servicio' then
    select d.anulado_en, s.estado,
           exists (select 1 from public.pagos_orden_servicio p
                    where p.orden_servicio_id = s.id and p.anulado_en is null and p.cancela) as pagada
      into t from public.documentos_orden_servicio d
      join public.ordenes_servicio s on s.id = d.orden_servicio_id
     where d.id = p_id;
    if not found then return 0; end if;
    v_ya := array[
      case when t.anulado_en is not null or t.estado = 'ANULADA' or t.pagada
           then 'Comprobante de servicio por pagar: %' end
    ];

  -- Almacén -----------------------------------------------------------------------------------
  when 'materiales' then
    select * into t from public.materiales x where x.id = p_id;
    if not found then return 0; end if;
    v_ya := array[
      case when not t.activo or t.stock_minimo is null or public.saldo_material_interno(p_id) >= t.stock_minimo
           then 'Stock bajo: %' end
    ];

  when 'prestamos_entre_codigos' then
    -- El aviso cuelga del movimiento con que salió lo prestado, no del préstamo.
    v_ya := array[
      case when not exists (select 1 from public.prestamos_entre_codigos p
                             where p.movimiento_id = p_id and p.estado = 'PENDIENTE')
           then 'Préstamo entre códigos: registra la reposición' end
    ];

  -- Subcontratos y recibos --------------------------------------------------------------------
  when 'subcontratos' then
    select * into t from public.subcontratos x where x.id = p_id;
    if not found then return 0; end if;
    v_ya := array[
      case when t.estado = 'ANULADO' or t.costo_estado is distinct from 'POR_APROBAR' then 'Costo por aprobar: %' end,
      case when t.estado = 'ANULADO' or t.costo_estado is distinct from 'OBSERVADO' then 'Costo observado: %' end,
      case when t.estado = 'ANULADO'
             or not exists (select 1 from public.recibos_honorarios r
                             where r.subcontrato_id = p_id and r.anulado_en is null
                               and not exists (select 1 from public.pagos_recibo_honorarios g
                                                where g.recibo_id = r.id and g.anulado_en is null)) then 'Recibos por pagar: %' end,
      case when t.estado <> 'VIGENTE' or t.fin_real is null then 'Terminó según el supervisor: %' end,
      case when t.estado <> 'VIGENTE' or t.fin_real is not null then 'Subcontrato para tu área: %' end
    ];

  when 'recibos_honorarios' then
    select * into t from public.recibos_honorarios x where x.id = p_id;
    if not found then return 0; end if;
    v_ya := array[
      case when t.anulado_en is not null
             or exists (select 1 from public.pagos_recibo_honorarios g where g.recibo_id = p_id and g.anulado_en is null)
           then 'Recibo por honorarios por pagar: %' end,
      case when t.anulado_en is null
             or exists (select 1 from public.recibos_honorarios r
                         where r.subcontrato_id = t.subcontrato_id and r.anulado_en is null and r.creado_en > t.anulado_en)
           then 'Contabilidad anuló el recibo %' end
    ];

  when 'rxh_personal' then
    select * into t from public.rxh_personal x where x.id = p_id;
    if not found then return 0; end if;
    v_ya := array[
      case when t.estado <> 'POR_APROBAR' or t.anulado_en is not null then 'Recibo por honorarios por aprobar: %' end,
      case when t.estado <> 'POR_APROBAR' or t.anulado_en is not null then '% contestó: recibo %' end,
      case when t.estado <> 'OBSERVADO' or t.anulado_en is not null then 'Gerencia observó el recibo %' end,
      case when t.anulado_en is not null
             or exists (select 1 from public.rxh_personal_pagos g where g.rxh_id = p_id and g.anulado_en is null)
           then 'Recibo por honorarios por pagar: %' end,
      case when t.anulado_en is null
             or exists (select 1 from public.rxh_personal r
                         where r.trabajador_id = t.trabajador_id and r.anulado_en is null and r.creado_en > t.anulado_en
                           and r.periodo_desde <= t.periodo_hasta and r.periodo_hasta >= t.periodo_desde)
           then 'Contabilidad anuló el recibo %' end
    ];

  when 'planillas_diarias' then
    select * into t from public.planillas_diarias x where x.id = p_id;
    if not found then return 0; end if;
    v_ya := array[
      case when t.anulado_en is not null
             or not exists (select 1 from public.planilla_diaria_personas p where p.planilla_id = p_id and p.pago_id is null)
           then 'Planilla diaria por pagar: %' end,
      case when t.anulado_en is not null
             or not exists (select 1 from public.planilla_diaria_personas p
                             where p.planilla_id = p_id and p.boleta_entregada_en is null)
           then 'Boletas por entregar: %' end
    ];

  -- Tributos, trámites, activos ---------------------------------------------------------------
  when 'ordenes_tributo' then
    select o.*,
           exists (select 1 from public.ordenes_tributo_pagos p where p.orden_id = o.id and p.anulado_en is null) as pagada,
           exists (select 1 from public.ordenes_tributo c where c.corrige_a = o.id and c.anulada_en is null) as corregida
      into t from public.ordenes_tributo o where o.id = p_id;
    if not found then return 0; end if;
    v_ya := array[
      case when t.estado <> 'POR_APROBAR' or t.anulada_en is not null then 'Tributo por aprobar: %' end,
      case when t.pagada or t.anulada_en is not null then 'Tributo por pagar: %' end,
      case when t.pagada or t.anulada_en is not null or t.corregida then 'Vence %' end,
      case when t.pagada or t.anulada_en is not null or t.corregida then 'Venció sin pagarse: %' end,
      case when t.anulada_en is not null or t.corregida then 'Gerencia rechazó la orden %' end
    ];
    -- A Gerencia el plazo se lo recuerda mientras le toca a ella: decidida, ya no.
    v_permiso := 'tributos.aprobar';
    v_ya_del_permiso := array[
      case when t.estado <> 'POR_APROBAR' then 'Vence %' end,
      case when t.estado <> 'POR_APROBAR' then 'Venció sin pagarse: %' end
    ];

  when 'tramites' then
    select x.*,
           exists (select 1 from public.tramites r where r.renueva_a = x.id and r.estado <> 'ANULADO') as en_renovacion
      into t from public.tramites x where x.id = p_id;
    if not found then return 0; end if;
    v_ya := array[
      case when t.anulado_en is not null or t.anulacion_pedida_en is null or t.anulacion_rechazada_en is not null
           then 'Anulación por aprobar: %' end,
      -- El que abre el sistema pide iniciarlo; el que registró una persona solo cuenta que existe.
      case when t.estado in ('CONCLUIDO', 'ANULADO') or (t.estado <> 'POR_INICIAR' and t.origen <> 'MANUAL')
           then 'Trámite nuevo: %' end,
      case when t.estado <> 'POR_INICIAR' then 'Renovación abierta: %' end,
      -- Cambió la fecha: el plazo que decía el aviso ya no es ese (`tramite_avisos` guarda para qué fecha se avisó).
      case when t.estado in ('CONCLUIDO', 'ANULADO')
             or not exists (select 1 from public.tramite_avisos a
                             where a.tramite_id = p_id and a.tipo = 'POR_VENCER' and a.fecha = t.fecha_limite) then 'Por vencer: %' end,
      case when t.estado in ('CONCLUIDO', 'ANULADO')
             or not exists (select 1 from public.tramite_avisos a
                             where a.tramite_id = p_id and a.tipo = 'VENCIDO' and a.fecha = t.fecha_limite) then 'Venció el trámite %' end,
      case when t.estado = 'ANULADO' or t.en_renovacion
             or not exists (select 1 from public.tramite_avisos a
                             where a.tramite_id = p_id and a.tipo = 'VIGENCIA_VENCIDA' and a.fecha = t.vigente_hasta)
           then 'Venció el documento del %' end
    ];

  when 'activo_polizas' then
    select p.*, a.estado as activo_estado,
           -- La misma cuenta que `pagoDePoliza` de la pantalla: el pago que la cancela; sin
           -- prima, cualquiera; con prima, lo pagado en su moneda.
           exists (select 1 from public.activo_pagos g
                    where g.poliza_id = p.id and g.anulado_en is null and (g.cancela or p.monto is null))
             or coalesce((select sum(g.monto) from public.activo_pagos g
                           where g.poliza_id = p.id and g.anulado_en is null and g.moneda = p.moneda), 0) >= p.monto as pagada,
           exists (select 1 from public.activo_polizas q
                    where q.activo_id = p.activo_id and q.tipo = p.tipo and q.anulada_en is null
                      and q.vigente_hasta > p.vigente_hasta) as renovada
      into t from public.activo_polizas p join public.activos a on a.id = p.activo_id where p.id = p_id;
    if not found then return 0; end if;
    v_ya := array[
      case when t.anulada_en is not null or t.pagada then '% por pagar: %' end,
      case when t.anulada_en is not null or t.renovada or t.activo_estado <> 'EN_USO' then '% por vencer: %' end,
      case when t.anulada_en is not null or t.renovada or t.activo_estado <> 'EN_USO' then 'Venció el %' end
    ];

  when 'informes_mensuales' then
    select i.*, a.jefe_id into t from public.informes_mensuales i join public.areas a on a.id = i.area_id where i.id = p_id;
    if not found then return 0; end if;
    v_ya := array[
      case when t.estado <> 'BORRADOR' then 'Tu informe mensual ya está abierto' end
    ];
    -- El área cambió de responsable: a quien ya no lo es, no se le pide.
    v_sueltos := array(select n.id from public.notificaciones n
     where n.origen_tabla = p_tabla and n.origen_id = p_id and n.leida_en is null
       and n.titulo = 'Tu informe mensual ya está abierto' and n.usuario_id is distinct from t.jefe_id);

  -- Ventas ------------------------------------------------------------------------------------
  when 'cotizaciones_pdf' then
    select * into t from public.cotizaciones_pdf x where x.id = p_id;
    if not found then return 0; end if;
    v_con_ot := (select count(*) from public.ordenes_trabajo o where o.cotizacion_pdf_id = p_id and o.estado <> 'ANULADA')
              + cardinality(public.ordenes_que_salieron_de_la_cotizacion(p_id, null));
    v_ya := array[
      case when t.estado <> 'POR_REVISAR' then 'Cotización por revisar' end,
      case when t.estado <> 'POR_REVISAR' then 'Cotización corregida' end,
      case when t.estado <> 'RECHAZADA' then 'Gerencia rechazó tu cotización' end,
      case when t.estado <> 'APROBADA' or v_con_ot >= t.cantidad_unidades then 'Cotización aprobada: %' end,
      case when t.estado <> 'APROBADA' or v_con_ot >= t.cantidad_unidades then 'Tu venta volvió a esperar su OT' end,
      case when t.estado <> 'APROBADA' or v_con_ot >= t.cantidad_unidades then 'Una venta volvió a esperar su OT' end
    ];

  when 'facturas_venta' then
    select f.*, exists (select 1 from public.cobros_factura_venta c
                         where c.factura_id = f.id and c.anulado_en is null and c.cancela) as cobrada
      into t from public.facturas_venta f where f.id = p_id;
    if not found then return 0; end if;
    v_ya := array[
      case when t.anulada_en is not null or t.cobrada then 'Factura por cobrar: %' end
    ];

  -- Órdenes de trabajo ------------------------------------------------------------------------
  when 'ordenes_trabajo' then
    select o.*, public.normalizar_codigo_interno(
                  case when o.tipo_trabajo::text in ('MANTENIMIENTO', 'GARANTIA')
                       then public.codigo_de_la_ot(o.numero) else u.codigo_interno end) as codigo
      into t from public.ordenes_trabajo o left join public.unidades u on u.id = o.unidad_id where o.id = p_id;
    if not found then return 0; end if;
    -- La unidad ya está terminada, o la OT se anuló: lo que pedía empezar ya no va.
    v_fuera := t.estado::text in ('TERMINADA', 'ENTREGADA', 'FACTURADA', 'ANULADA');
    v_planos := v_fuera or exists (select 1 from public.codigo_planos p where p.codigo_interno = t.codigo and p.anulado_en is null);
    v_lista := v_fuera or exists (select 1 from public.codigo_materiales m where m.codigo_interno = t.codigo and m.quitado_en is null);
    v_acta := t.estado::text not in ('TERMINADA', 'ENTREGADA')
              or exists (select 1 from public.ot_entregas a where a.orden_id = p_id);
    v_ya := array[
      case when t.estado <> 'BORRADOR' then 'Orden % por aprobar' end,
      case when t.estado <> 'BORRADOR' then 'Orden por revisar' end,
      -- Las etapas las pone Recursos Humanos: a Diseño le tocan los planos y la lista.
      case when v_planos then 'Orden % aprobada: falta el desglose' end,
      case when v_planos and v_lista then 'Código nuevo con su OT' end,
      -- Al taller le cuenta que viene un código: espera a que cada área lo lea.
      case when v_fuera then 'Código nuevo en el taller' end,
      case when v_fuera then 'Orden % aprobada' end,
      -- El código llegó al 100 % y la OT no pasó sola a Terminada (20270101100000): a Recursos
      -- Humanos le falta poner la etapa; a Administración, darla por terminada.
      case when v_fuera then 'Falta una etapa en %' end,
      case when v_fuera then 'La OT % no termina sola' end,
      case when t.estado::text not in ('TERMINADA', 'ENTREGADA')
             or exists (select 1 from public.liberaciones_tesoreria l where l.orden_id = p_id)
           then 'Orden % terminada: falta liberar la salida' end,
      case when v_acta then 'Orden % terminada' end,
      case when v_acta then 'Orden % entregada: falta el acta' end,
      case when t.estado <> 'ENTREGADA' then 'Orden % entregada: falta facturar' end,
      case when t.estado <> 'ENTREGADA' then 'Orden % entregada: márcala como facturada' end,
      case when not exists (select 1 from public.ot_estados_sin_poner_al_dia s where s.orden_id = p_id)
           then 'La OT % no se pudo poner al día sola' end,
      case when t.estado::text in ('ENTREGADA', 'FACTURADA', 'ANULADA')
             or public.semaforo_de_fecha(t.fecha_entrega_comprometida) not in ('AMBAR', 'ROJO') then 'Entrega por vencer: %' end,
      case when t.estado::text in ('ENTREGADA', 'FACTURADA', 'ANULADA')
             or public.semaforo_de_fecha(t.fecha_entrega_comprometida) <> 'ROJO' then 'Entrega vencida: %' end,
      case when t.estado::text in ('ENTREGADA', 'FACTURADA', 'ANULADA') then 'El código % pasa la entrega prometida%' end,
      case when t.estado::text in ('ENTREGADA', 'FACTURADA', 'ANULADA') then 'El código % termina después de la entrega prometida' end,
      case when t.estado <> 'PAUSADA' then 'Orden % pausada · %' end
    ];

  when 'ot_observaciones' then
    v_ya := array[
      case when exists (select 1 from public.ot_observaciones o where o.id = p_id and o.resuelta_en is not null)
           then 'Observación en la orden %' end
    ];

  when 'ot_avances', 'ot_actividad_avances', 'flota_avances' then
    if p_tabla = 'ot_avances' then
      select a.revision into t from public.ot_avances a where a.id = p_id;
    elsif p_tabla = 'ot_actividad_avances' then
      select a.revision into t from public.ot_actividad_avances a where a.id = p_id;
    else
      select a.revision into t from public.flota_avances a where a.id = p_id;
    end if;
    if not found then return 0; end if;
    v_ya := array[
      case when t.revision <> 'OBSERVADO' then 'El jefe observó tu reporte' end,
      case when t.revision <> 'PENDIENTE' then 'Corrigieron el reporte que observaste' end
    ];

  -- Planificación -----------------------------------------------------------------------------
  when 'codigo_etapas' then
    select * into t from public.codigo_etapas x where x.id = p_id;
    if not found then return 0; end if;
    v_raiz := coalesce(t.padre_id, t.id);
    -- El código ya no se entrega a nadie: su unidad salió o sus OT se anularon.
    v_fuera := not exists (select 1 from public.tiempos_de_entrega_codigos_calculado(t.codigo_interno) c
                            where c.codigo = t.codigo_interno);
    v_ya := array[
      case when v_fuera
             or not exists (select 1 from public.codigo_etapas e
                             where (e.id = v_raiz or e.padre_id = v_raiz) and e.quitada_en is null and e.fin_real is null
                               and public.semaforo_de_fecha(e.fin_plan) in ('AMBAR', 'ROJO')) then 'Por vencer: %' end,
      case when v_fuera
             or not exists (select 1 from public.codigo_etapas e
                             where (e.id = v_raiz or e.padre_id = v_raiz) and e.quitada_en is null and e.fin_real is null
                               and public.semaforo_de_fecha(e.fin_plan) = 'ROJO') then 'Vencida: %' end,
      case when v_fuera or t.quitada_en is not null or t.inicio_real is not null or t.fin_real is not null
           then 'Etapa nueva para tu área: %' end,
      case when v_fuera or t.quitada_en is not null or t.inicio_real is not null or t.fin_real is not null
           then 'Fecha para %' end,
      case when v_fuera or t.quitada_en is not null or t.fin_real is not null then 'Cambió la fecha de %' end,
      -- Al supervisor del área (20270101100000): la etapa que falta cerrar para que la OT termine.
      case when v_fuera or t.quitada_en is not null or t.fin_real is not null then 'Falta cerrar la etapa % de %' end,
      case when v_fuera or t.quitada_en is not null or t.fin_real is not null
             or not public.etapa_tiene_actividades_fuera_del_plazo(v_raiz) then 'Plazo sin ampliar: %' end
    ];
    -- La etapa pasó a otra área: a la de antes ya no le toca.
    v_sueltos := array(select n.id from public.notificaciones n
     where n.origen_tabla = p_tabla and n.origen_id = p_id and n.leida_en is null
       and (n.titulo like 'Etapa nueva para tu área: %' or n.titulo like 'Fecha para %' or n.titulo like 'Cambió la fecha de %')
       and exists (select 1 from public.usuarios u
                    where u.id = n.usuario_id and u.area_id is distinct from t.area_id
                      and exists (select 1 from public.roles_permisos rp
                                   where rp.rol_id = u.rol_id and rp.permiso_codigo = 'codigos_internos.area')
                      and not exists (select 1 from public.roles_permisos rp
                                       where rp.rol_id = u.rol_id and rp.permiso_codigo = 'produccion.cualquier_area')));

  -- Vehículos ---------------------------------------------------------------------------------
  when 'registro_vehiculo_revisiones' then
    select r.*, v.salida_en, v.anulado_en,
           exists (select 1 from public.registro_vehiculo_revisiones s
                    where s.registro_id = r.registro_id and s.id <> r.id and s.creado_en > r.creado_en) as otra_despues
      into t from public.registro_vehiculo_revisiones r join public.registro_vehiculos v on v.id = r.registro_id
     where r.id = p_id;
    if not found then return 0; end if;
    v_ya := array[
      case when t.estado <> 'PENDIENTE' or t.anulado_en is not null then 'Revisar la salida de %' end,
      case when t.otra_despues or t.salida_en is not null or t.anulado_en is not null then 'Tesorería observó la salida de %' end,
      case when t.otra_despues or t.salida_en is not null or t.anulado_en is not null then 'Tesorería revisó la salida de %' end
    ];

  when 'registro_vehiculos' then
    select v.*, exists (select 1 from public.registro_vehiculo_revisiones r where r.registro_id = v.id) as revisada
      into t from public.registro_vehiculos v where v.id = p_id;
    if not found then return 0; end if;
    v_ya := array[
      case when t.revisada or t.salida_en is not null or t.anulado_en is not null then 'La garantía de la OT %' end,
      case when t.revisada or t.salida_en is not null or t.anulado_en is not null then 'El mantenimiento de la OT %' end
    ];

  -- Garantías, averías, calidad, SSOMA --------------------------------------------------------
  when 'garantia_reclamos' then
    select * into t from public.garantia_reclamos x where x.id = p_id;
    if not found then return 0; end if;
    v_ya := array[
      case when t.estado <> 'CON_OT' or t.causa is not null then 'Anota la causa del reclamo %' end,
      case when t.estado in ('CERRADO', 'NO_PROCEDE', 'ANULADO') then 'Reclamo de garantía %' end,
      case when t.estado in ('CERRADO', 'NO_PROCEDE', 'ANULADO') then 'Reclamo %: su unidad está confirmada' end
    ];
    v_permiso := 'garantias.atender';
    v_ya_del_permiso := array[
      case when t.estado <> 'REGISTRADO' then 'Reclamo de garantía %' end,
      case when t.estado <> 'REGISTRADO' then 'Reclamo %: su unidad está confirmada' end
    ];

  when 'averias' then
    select * into t from public.averias x where x.id = p_id;
    if not found then return 0; end if;
    v_ya := array[
      -- Cerrada todavía puede volver: al jefe del área le espera hasta que quien la reportó confirme.
      case when t.estado in ('CONFIRMADA', 'ANULADA') then 'Avería AV-%' end,
      case when t.estado in ('CONFIRMADA', 'ANULADA') then 'Posible avería AV-%' end,
      case when t.estado in ('CERRADA', 'CONFIRMADA', 'ANULADA') then 'No quedó bien: %' end,
      -- El riesgo para las personas lo lee SSOMA aunque el equipo ya esté reparado.
      case when t.estado = 'ANULADA' then 'Riesgo para las personas: %' end,
      case when t.estado <> 'CERRADA' or t.confirmada_en is not null then 'Mantenimiento cerró %' end
    ];
    v_permiso := 'averias.atender';
    v_ya_del_permiso := array[
      case when t.estado <> 'REPORTADA' then 'Avería AV-%' end,
      case when t.estado <> 'REPORTADA' then 'Posible avería AV-%' end
    ];

  when 'calidad_inspecciones' then
    select * into t from public.calidad_inspecciones x where x.id = p_id;
    if not found then return 0; end if;
    v_ya := array[
      case when t.estado <> 'OBSERVADA' then 'Calidad observó %' end,
      case when t.estado <> 'OBSERVADA' then 'Calidad volvió a observar %' end,
      case when t.estado <> 'CORREGIDA' then 'El área corrigió %' end
    ];

  when 'ssoma_acciones' then
    select * into t from public.ssoma_acciones x where x.id = p_id;
    if not found then return 0; end if;
    v_ya := array[
      case when t.estado <> 'ABIERTA' then 'Acción correctiva a tu cargo (%' end,
      case when t.estado <> 'ABIERTA' then 'SSOMA reabrió tu acción correctiva (%' end,
      case when t.estado <> 'ABIERTA' then 'Tu acción correctiva (%' end,
      case when t.estado <> 'CERRADA' then 'Acción cerrada con evidencia (%' end
    ];
    -- La acción pasó a otra persona: a la de antes ya no le toca.
    v_sueltos := array(select n.id from public.notificaciones n
     where n.origen_tabla = p_tabla and n.origen_id = p_id and n.leida_en is null
       and n.usuario_id is distinct from t.responsable_id
       and public.familia_del_aviso(n.origen_tabla, n.titulo) = 'A_TU_CARGO');

  when 'ssoma_reportes' then
    v_ya := array[
      case when exists (select 1 from public.ssoma_reportes r where r.id = p_id and r.estado <> 'REPORTADO')
           then 'Accidente reportado en %' end,
      case when exists (select 1 from public.ssoma_reportes r where r.id = p_id and r.estado <> 'REPORTADO')
           then 'Incidente reportado en %' end,
      case when exists (select 1 from public.ssoma_reportes r where r.id = p_id and r.estado <> 'REPORTADO')
           then 'Condición insegura reportada en %' end
    ];

  -- Diseño y reportes diarios -----------------------------------------------------------------
  when 'diseno_informes' then
    select * into t from public.diseno_informes x where x.id = p_id;
    if not found then return 0; end if;
    v_ya := array[
      case when t.estado <> 'EN_REVISION' then 'Informe de Diseño pendiente de revisión' end,
      case when t.estado <> 'OBSERVADO' then 'Informe de Diseño devuelto para corregir' end
    ];

  when 'diseno_evaluaciones' then
    select * into t from public.diseno_evaluaciones x where x.id = p_id;
    if not found then return 0; end if;
    v_ya := array[
      case when t.estado <> 'ENVIADA' then 'Evaluación de desempeño por recibir: %' end,
      case when t.estado <> 'OBSERVADA' then 'Evaluación devuelta para corregir: %' end
    ];

  when 'reportes_diarios' then
    select r.*, exists (select 1 from public.reportes_diarios c where c.reemplaza_a = r.id) as corregido
      into t from public.reportes_diarios r where r.id = p_id;
    if not found then return 0; end if;
    v_ya := array[
      case when t.anulado_en is not null or t.observado_en is not null
             or (t.visto_gerencia_en is not null and t.visto_rrhh_en is not null) then 'Reporte diario por validar: %' end,
      case when t.anulado_en is not null or t.observado_en is not null
             or (t.visto_gerencia_en is not null and t.visto_rrhh_en is not null) then 'Reporte corregido por validar: %' end,
      case when t.anulado_en is not null or t.corregido or t.observado_en is null then 'Reporte observado por %' end
    ];
    -- El visto es de cada área: el de Gerencia no le quita el suyo a Recursos Humanos.
    v_sueltos := array(select n.id from public.notificaciones n
     where n.origen_tabla = p_tabla and n.origen_id = p_id and n.leida_en is null
       and (n.titulo like 'Reporte diario por validar: %' or n.titulo like 'Reporte corregido por validar: %')
       and exists (select 1 from public.usuarios u
                     join public.roles_permisos rp on rp.rol_id = u.rol_id
                    where u.id = n.usuario_id
                      and ((t.visto_gerencia_en is not null and rp.permiso_codigo = 'reporte_diario.validar_gerencia')
                        or (t.visto_rrhh_en is not null and rp.permiso_codigo = 'reporte_diario.validar_rrhh'))));

  else
    return 0;
  end case;

  -- El que otra transacción está marcando ahora mismo se deja pasar: esperar por
  -- él retendría el trabajo de la persona.
  update public.notificaciones a
     set leida_en = now()
   where a.id in (
     select n.id from public.notificaciones n
      where n.origen_tabla = p_tabla and n.origen_id = p_id and n.leida_en is null
        and (n.titulo like any (array_remove(v_ya, null))
             or n.id = any (v_sueltos)
             or (n.titulo like any (array_remove(v_ya_del_permiso, null))
                 and exists (select 1 from public.usuarios u
                               join public.roles_permisos rp on rp.rol_id = u.rol_id and rp.permiso_codigo = v_permiso
                              where u.id = n.usuario_id)))
        for update skip locked);
  get diagnostics v_n = row_count;
  return v_n;
  exception when others then
    -- Dar por leído un aviso no puede tumbar lo que la persona está registrando.
    raise warning 'No se pudieron cerrar los avisos de % %: %', p_tabla, p_id, sqlerrm;
    return 0;
  end;
end;
$$;
comment on function public.cerrar_avisos_cumplidos(text, uuid) is
  'Da por leídos los avisos de un documento cuyo trabajo ya está hecho, para quien los recibió. Mira el estado del documento, no quién lo cambió. Una clase de aviso nueva que pida algo se agrega aquí con su condición.';
revoke all on function public.cerrar_avisos_cumplidos(text, uuid) from public, anon, authenticated;

-- El insumo que ya entraba en el metrado y dejó de entrar (Diseño lo amplió por error y lo
-- devolvió, o quien pidió subió otra vez la cantidad) vuelve a esperar su visto o su corrección:
-- el aviso que se había cerrado por eso vuelve a quedar sin leer. Solo si antes entraba: el que
-- la persona ya leyó y sigue igual no se le reabre.
create or replace function public.reabrir_avisos_del_metrado(
  p_requerimiento uuid, p_material uuid, p_metrado_que_bajo numeric, p_cantidad_que_subio numeric, p_linea uuid default null)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_titulos text[];
begin
  if not exists (select 1 from public.notificaciones n
                  where n.origen_id = p_requerimiento and n.origen_tabla = 'requerimientos' and n.leida_en is not null
                    and (n.titulo like 'Por autorizar: %' or n.titulo like 'No autorizado: %')) then
    return;
  end if;
  select array_agg(distinct case m.estado when 'POR_AUTORIZAR' then 'Por autorizar: %' else 'No autorizado: %' end)
    into v_titulos
    from public.metrado_por_linea(array[p_requerimiento]) m
    join public.requerimiento_lineas l on l.id = m.linea_id
   where m.estado in ('POR_AUTORIZAR', 'RECHAZADO')
     and l.material_id = p_material and (p_linea is null or l.id = p_linea)
     and m.pedido_antes + l.cantidad - p_cantidad_que_subio <= coalesce(m.metrado, 0) + p_metrado_que_bajo;
  update public.notificaciones a
     set leida_en = null
   where a.leida_en is not null
     and a.id in (
       select distinct on (n.usuario_id, t.titulo) n.id
         from unnest(v_titulos) t(titulo)
         join public.notificaciones n on n.titulo like t.titulo
         join public.usuarios u on u.id = n.usuario_id and u.activo
        where n.origen_tabla = 'requerimientos' and n.origen_id = p_requerimiento
          and n.usuario_id is distinct from public.usuario_actual()
          -- El visto lo da quien hoy tiene ese permiso: al que cambió de puesto no se le reabre.
          and (t.titulo <> 'Por autorizar: %'
               or exists (select 1 from public.roles_permisos rp
                           where rp.rol_id = u.rol_id and rp.permiso_codigo = 'requerimientos.autorizar_metrado'))
        order by n.usuario_id, t.titulo, n.creado_en desc);
end;
$$;
comment on function public.reabrir_avisos_del_metrado(uuid, uuid, numeric, numeric, uuid) is
  'Deja otra vez sin leer «Por autorizar» o «No autorizado» de un RQ cuando un insumo que ya entraba en el metrado deja de entrar. La llama fn_avisos_cumplidos.';
revoke all on function public.reabrir_avisos_del_metrado(uuid, uuid, numeric, numeric, uuid) from public, anon, authenticated;

-- 4. Quién la llama: cada tabla de donde sale ese estado --------------------------------------

create or replace function public.fn_avisos_cumplidos()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  f record;
  x record;
  v_bajo numeric;
begin
  if tg_op = 'UPDATE' then
    if new is not distinct from old then return null; end if;
    f := new;
  elsif tg_op = 'DELETE' then
    f := old;
  else
    f := new;
  end if;

  begin
  case tg_table_name
  -- El aviso cuelga del documento mismo.
  when 'requerimientos', 'ordenes_compra_materiales', 'materiales', 'planillas_diarias', 'informes_mensuales', 'cotizaciones_pdf',
       'ot_observaciones', 'ot_avances', 'ot_actividad_avances', 'flota_avances', 'garantia_reclamos', 'averias',
       'calidad_inspecciones', 'ssoma_acciones', 'ssoma_reportes', 'diseno_informes', 'diseno_evaluaciones', 'facturas_venta' then
    perform public.cerrar_avisos_cumplidos(tg_table_name, f.id);

  -- Requerimientos
  when 'requerimiento_lineas' then
    perform public.cerrar_avisos_cumplidos('requerimientos', f.requerimiento_id);
    if tg_op = 'UPDATE' and new.material_id = old.material_id and new.cantidad > old.cantidad then
      perform public.reabrir_avisos_del_metrado(new.requerimiento_id, new.material_id, 0, new.cantidad - old.cantidad, new.id);
    end if;
  when 'requerimiento_sustentos' then
    perform public.cerrar_avisos_cumplidos('requerimientos', l.requerimiento_id)
       from public.requerimiento_lineas l where l.id = f.requerimiento_linea_id;
  when 'conformidad_salidas' then
    perform public.cerrar_avisos_cumplidos('requerimientos', f.requerimiento_id);

  -- Compras
  when 'programacion_recojo', 'guias_remision_compra', 'ingresos_pendientes_almacen', 'pagos_orden_compra',
       'devoluciones_orden_compra', 'adquisiciones_ordenes_compra' then
    perform public.cerrar_avisos_cumplidos('ordenes_compra_materiales', f.orden_compra_id);
  when 'documentos_compra_material' then
    perform public.cerrar_avisos_cumplidos('documentos_compra_material', f.id);
    perform public.cerrar_avisos_cumplidos('ordenes_compra_materiales', f.orden_compra_id);
  when 'pagos_parte_con_boleta' then
    perform public.cerrar_avisos_cumplidos('documentos_compra_material', f.documento_compra_id);
    perform public.cerrar_avisos_cumplidos('ordenes_compra_materiales', f.orden_compra_id);
  when 'adquisiciones' then
    perform public.cerrar_avisos_cumplidos('ordenes_compra_materiales', o.id)
       from (select f.orden_compra_id as id
             union select a.orden_compra_id from public.adquisiciones_ordenes_compra a where a.adquisicion_id = f.id) o;
  when 'pagos_adquisicion', 'notas_credito_compra' then
    perform public.cerrar_avisos_cumplidos('ordenes_compra_materiales', o.id)
       from (select q.orden_compra_id as id from public.adquisiciones q where q.id = f.adquisicion_id
             union select a.orden_compra_id from public.adquisiciones_ordenes_compra a where a.adquisicion_id = f.adquisicion_id) o;
    if tg_table_name = 'pagos_adquisicion' then
      perform public.cerrar_avisos_cumplidos('notas_credito_compra', f.nota_credito_id);
    else
      perform public.cerrar_avisos_cumplidos('notas_credito_compra', f.id);
    end if;
  when 'reembolsos_nota_credito' then
    perform public.cerrar_avisos_cumplidos('notas_credito_compra', f.nota_credito_id);

  -- Servicios
  when 'ordenes_servicio' then
    perform public.cerrar_avisos_cumplidos('ordenes_servicio', f.id);
    perform public.cerrar_avisos_cumplidos('documentos_orden_servicio', d.id)
       from public.documentos_orden_servicio d where d.orden_servicio_id = f.id;
  when 'documentos_orden_servicio' then
    perform public.cerrar_avisos_cumplidos('documentos_orden_servicio', f.id);
  when 'pagos_orden_servicio' then
    perform public.cerrar_avisos_cumplidos('documentos_orden_servicio', d.id)
       from public.documentos_orden_servicio d where d.orden_servicio_id = f.orden_servicio_id;

  -- Almacén
  when 'movimientos_materiales', 'conteos_inventario' then
    perform public.cerrar_avisos_cumplidos('materiales', f.material_id);
  when 'prestamos_entre_codigos' then
    perform public.cerrar_avisos_cumplidos('prestamos_entre_codigos', f.movimiento_id);

  -- Subcontratos y recibos
  when 'subcontratos' then
    perform public.cerrar_avisos_cumplidos('subcontratos', f.id);
  when 'recibos_honorarios' then
    perform public.cerrar_avisos_cumplidos('subcontratos', f.subcontrato_id);
    -- El que reemplaza al anulado cierra el aviso del anulado.
    perform public.cerrar_avisos_cumplidos('recibos_honorarios', r.id)
       from public.recibos_honorarios r
      where r.id = f.id or (r.subcontrato_id = f.subcontrato_id and r.anulado_en is not null);
  when 'pagos_recibo_honorarios' then
    perform public.cerrar_avisos_cumplidos('recibos_honorarios', f.recibo_id);
    perform public.cerrar_avisos_cumplidos('subcontratos', r.subcontrato_id)
       from public.recibos_honorarios r where r.id = f.recibo_id;
  when 'rxh_personal' then
    perform public.cerrar_avisos_cumplidos('rxh_personal', r.id)
       from public.rxh_personal r
      where r.id = f.id or (r.trabajador_id = f.trabajador_id and r.anulado_en is not null);
  when 'rxh_personal_pagos' then
    perform public.cerrar_avisos_cumplidos('rxh_personal', f.rxh_id);
  when 'planilla_diaria_personas' then
    perform public.cerrar_avisos_cumplidos('planillas_diarias', f.planilla_id);

  -- Tributos, trámites, activos
  -- La revisión diaria avisa una vez de cada plazo y lo deja anotado. Si lo que cerró ese
  -- aviso se deshace, se borra lo anotado de ese plazo y la revisión siguiente avisa otra vez.
  when 'ordenes_tributo' then
    -- La que la corregía se anuló: la rechazada vuelve a esperar que Contabilidad la emita bien.
    if tg_op = 'UPDATE' and new.anulada_en is not null and old.anulada_en is null then
      delete from public.orden_tributo_avisos a where a.orden_id = new.corrige_a;
    end if;
    perform public.cerrar_avisos_cumplidos('ordenes_tributo', f.id);
    perform public.cerrar_avisos_cumplidos('ordenes_tributo', f.corrige_a);
  when 'ordenes_tributo_pagos' then
    if tg_op = 'UPDATE' and new.anulado_en is not null and old.anulado_en is null then
      delete from public.orden_tributo_avisos a where a.orden_id = new.orden_id;
    end if;
    perform public.cerrar_avisos_cumplidos('ordenes_tributo', f.orden_id);
  when 'tramites' then
    if tg_op = 'UPDATE' then
      -- El plazo volvió a su fecha (se había cambiado por error), o el trámite que se había
      -- concluido volvió a estar en curso. Lo anotado de las otras fechas se queda.
      if new.fecha_limite is distinct from old.fecha_limite
         or (old.estado = 'CONCLUIDO' and new.estado not in ('CONCLUIDO', 'ANULADO')) then
        delete from public.tramite_avisos a
         where a.tramite_id = new.id and a.tipo in ('POR_VENCER', 'VENCIDO') and a.fecha = new.fecha_limite;
      end if;
      -- Su renovación se anuló: el documento vencido vuelve a estar sin quien lo renueve.
      if new.estado = 'ANULADO' and old.estado <> 'ANULADO' then
        delete from public.tramite_avisos a where a.tramite_id = new.renueva_a and a.tipo = 'VIGENCIA_VENCIDA';
      end if;
    end if;
    perform public.cerrar_avisos_cumplidos('tramites', f.id);
    perform public.cerrar_avisos_cumplidos('tramites', f.renueva_a);
  when 'activo_polizas' then
    -- Se anuló la que la renovaba: la de antes vuelve a regir.
    if tg_op = 'UPDATE' and new.anulada_en is not null and old.anulada_en is null then
      delete from public.activo_avisos a using public.activo_polizas p
       where p.id = a.poliza_id and p.activo_id = new.activo_id and p.tipo = new.tipo
         and p.anulada_en is null and p.vigente_hasta < new.vigente_hasta;
    end if;
    perform public.cerrar_avisos_cumplidos('activo_polizas', p.id)
       from public.activo_polizas p where p.activo_id = f.activo_id and p.tipo = f.tipo;
  when 'activo_pagos' then
    perform public.cerrar_avisos_cumplidos('activo_polizas', f.poliza_id);
  when 'activos' then
    perform public.cerrar_avisos_cumplidos('activo_polizas', p.id) from public.activo_polizas p where p.activo_id = f.id;
    -- Se anuló su venta o su baja: la revisión de mañana vuelve a avisar de lo que
    -- tenga por vencer o vencido (su aviso se fue con la venta).
    if new.estado = 'EN_USO' and old.estado <> 'EN_USO' then
      delete from public.activo_avisos a using public.activo_polizas p
       where p.id = a.poliza_id and p.activo_id = f.id;
    end if;
  when 'areas' then
    if new.jefe_id is distinct from old.jefe_id then
      perform public.cerrar_avisos_cumplidos('informes_mensuales', i.id)
         from public.informes_mensuales i where i.area_id = f.id and i.estado = 'BORRADOR';
    end if;

  -- Órdenes de trabajo
  when 'ordenes_trabajo' then
    perform public.cerrar_avisos_cumplidos('ordenes_trabajo', f.id);
    perform public.cerrar_avisos_cumplidos('cotizaciones_pdf', f.cotizacion_pdf_id);
    -- La unidad salió o la OT se anuló: los plazos de sus etapas ya no corren.
    if f.estado::text in ('ENTREGADA', 'FACTURADA', 'ANULADA') and (tg_op = 'INSERT' or new.estado is distinct from old.estado) then
      perform public.cerrar_avisos_cumplidos('codigo_etapas', e.id)
         from public.codigo_etapas e
        where e.codigo_interno = (
          select public.normalizar_codigo_interno(
                   case when f.tipo_trabajo::text in ('MANTENIMIENTO', 'GARANTIA')
                        then public.codigo_de_la_ot(f.numero) else u.codigo_interno end)
            from (select 1) z left join public.unidades u on u.id = f.unidad_id);
    end if;
  when 'liberaciones_tesoreria', 'ot_entregas', 'ot_estados_sin_poner_al_dia' then
    perform public.cerrar_avisos_cumplidos('ordenes_trabajo', f.orden_id);
  when 'codigo_planos', 'codigo_etapas', 'codigo_materiales' then
    if tg_table_name = 'codigo_etapas' then
      perform public.cerrar_avisos_cumplidos('codigo_etapas', f.id);
      perform public.cerrar_avisos_cumplidos('codigo_etapas', f.padre_id);
    end if;
    -- Diseño cambió el metrado: el insumo que ya entra no espera visto, ni que lo corrijan.
    if tg_table_name = 'codigo_materiales' then
      perform public.cerrar_avisos_cumplidos('requerimientos', r.id)
         from public.requerimientos r
        where public.normalizar_codigo_interno(r.codigo_interno) = f.codigo_interno
          and exists (select 1 from public.notificaciones n
                       where n.origen_id = r.id and n.origen_tabla = 'requerimientos' and n.leida_en is null
                         and (n.titulo like 'Por autorizar: %' or n.titulo like 'No autorizado: %'));
      -- Y si lo bajó, lo quitó o lo cambió por otro material, el que dejó de entrar vuelve a esperar.
      if tg_op = 'UPDATE' and old.quitado_en is null then
        v_bajo := old.cantidad - case when new.quitado_en is null and new.material_id = old.material_id then new.cantidad else 0 end;
        if v_bajo > 0 then
          perform public.reabrir_avisos_del_metrado(r.id, old.material_id, v_bajo, 0)
             from public.requerimientos r
            where public.normalizar_codigo_interno(r.codigo_interno) = old.codigo_interno
              and r.estado not in ('ENTREGADO', 'ANULADO');
        end if;
      end if;
    end if;
    -- El plano o el material del código: su OT ya no lo espera.
    if tg_op = 'INSERT' and tg_table_name <> 'codigo_etapas' then
      for x in select o.id from public.ordenes_trabajo o
                 left join public.unidades u on u.id = o.unidad_id
                where o.estado <> 'ANULADA'
                  and public.normalizar_codigo_interno(
                        case when o.tipo_trabajo::text in ('MANTENIMIENTO', 'GARANTIA')
                             then public.codigo_de_la_ot(o.numero) else u.codigo_interno end) = f.codigo_interno
      loop
        perform public.cerrar_avisos_cumplidos('ordenes_trabajo', x.id);
      end loop;
    end if;
  when 'cobros_factura_venta' then
    perform public.cerrar_avisos_cumplidos('facturas_venta', f.factura_id);

  -- Planos: solo el aviso de quien firmó que lo recibió. El «leído» de los demás lo mira Diseño.
  when 'codigo_plano_revisiones' then
    if new.recibido_en is not null and old.recibido_en is null then
      update public.notificaciones n
         set leida_en = now()
       where n.origen_tabla = 'codigo_planos' and n.origen_id = new.plano_id
         and n.usuario_id = new.recibido_por and n.creado_en = new.subido_en and n.leida_en is null;
    end if;

  -- Vehículos
  when 'registro_vehiculo_revisiones' then
    perform public.cerrar_avisos_cumplidos('registro_vehiculos', f.registro_id);
    perform public.cerrar_avisos_cumplidos('registro_vehiculo_revisiones', r.id)
       from public.registro_vehiculo_revisiones r where r.registro_id = f.registro_id;
  when 'registro_vehiculos' then
    perform public.cerrar_avisos_cumplidos('registro_vehiculos', f.id);
    perform public.cerrar_avisos_cumplidos('registro_vehiculo_revisiones', r.id)
       from public.registro_vehiculo_revisiones r where r.registro_id = f.id;

  when 'reportes_diarios' then
    perform public.cerrar_avisos_cumplidos('reportes_diarios', f.id);
    perform public.cerrar_avisos_cumplidos('reportes_diarios', f.reemplaza_a);
  else
    null;
  end case;
  exception when others then
    raise warning 'No se pudieron revisar los avisos de %: %', tg_table_name, sqlerrm;
  end;
  return null;
end;
$$;
revoke all on function public.fn_avisos_cumplidos() from public, anon, authenticated;

do $$
declare
  v_tabla text;
  v_cuando text;
begin
  foreach v_tabla in array array[
    'requerimientos', 'requerimiento_lineas', 'requerimiento_sustentos', 'conformidad_salidas',
    'ordenes_compra_materiales', 'programacion_recojo', 'guias_remision_compra', 'ingresos_pendientes_almacen',
    'pagos_orden_compra', 'devoluciones_orden_compra', 'documentos_compra_material', 'pagos_parte_con_boleta',
    'adquisiciones', 'adquisiciones_ordenes_compra', 'pagos_adquisicion', 'notas_credito_compra', 'reembolsos_nota_credito',
    'ordenes_servicio', 'documentos_orden_servicio', 'pagos_orden_servicio',
    'materiales', 'movimientos_materiales', 'conteos_inventario', 'prestamos_entre_codigos',
    'subcontratos', 'recibos_honorarios', 'pagos_recibo_honorarios', 'rxh_personal', 'rxh_personal_pagos',
    'planillas_diarias', 'planilla_diaria_personas',
    'ordenes_tributo', 'ordenes_tributo_pagos', 'tramites', 'activo_polizas', 'activo_pagos', 'activos',
    'informes_mensuales', 'areas',
    'cotizaciones_pdf', 'facturas_venta', 'cobros_factura_venta',
    'ordenes_trabajo', 'liberaciones_tesoreria', 'ot_entregas', 'ot_estados_sin_poner_al_dia',
    'ot_observaciones', 'ot_avances', 'ot_actividad_avances', 'flota_avances',
    'codigo_etapas', 'codigo_planos', 'codigo_materiales', 'codigo_plano_revisiones',
    'registro_vehiculos', 'registro_vehiculo_revisiones',
    'garantia_reclamos', 'averias', 'calidad_inspecciones', 'ssoma_acciones', 'ssoma_reportes',
    'diseno_informes', 'diseno_evaluaciones', 'reportes_diarios']
  loop
    v_cuando := case v_tabla
      -- El aviso nace después de su documento: el alta de estos no cierra nada.
      when 'areas' then 'update'
      when 'activos' then 'update'
      when 'codigo_plano_revisiones' then 'update'
      -- Estos se borran de verdad: la OC anulada sale de la lista del recojo y la
      -- OT que ya se puso al día sale de la lista de las que fallan.
      when 'programacion_recojo' then 'insert or update or delete'
      when 'ot_estados_sin_poner_al_dia' then 'delete'
      else 'insert or update' end;
    execute format('drop trigger if exists trg_avisos_cumplidos on public.%I', v_tabla);
    execute format('create trigger trg_avisos_cumplidos after %s on public.%I for each row execute function public.fn_avisos_cumplidos()',
                   v_cuando, v_tabla);
  end loop;
end $$;

comment on table public.tramite_avisos is
  'Cada aviso de vencimiento de un trámite que salió (de qué trámite, de qué tipo, por qué fecha y por cuál de los días de aviso de su tipo, a cuántas cuentas), cada renovación que abrió la revisión (RENOVACION, en el trámite que se renueva) y cada revisión diaria que corrió (REVISION). Lo escribe la revisión diaria; fn_avisos_cumplidos borra lo de un plazo que vuelve a correr, para que se avise otra vez. POR_RENOVAR es de antes de la entrega 4. Migraciones 20261127004000, 20261127170000 y 20270115500000.';
comment on table public.activo_avisos is
  'Cada aviso de SOAT o seguro por vencer (a 30, 15 y 7 días) o vencido que salió, para no repetirlo. Lo escribe la revisión diaria; fn_avisos_cumplidos borra lo de la póliza que vuelve a regir (se anuló la que la renovaba, o la venta de su activo), para que se avise otra vez. Migraciones 20261213100000 y 20270115500000.';
comment on table public.orden_tributo_avisos is
  'Cada aviso de una orden de tributos por vencer (a 5, 3 y 1 días y el mismo día) o vencida que salió, para no repetirlo. Lo escribe la revisión diaria; fn_avisos_cumplidos borra lo de la orden que vuelve a estar pendiente (se anuló su pago, o la que corregía a la rechazada), para que se avise otra vez. Migraciones 20261230601000 y 20270115500000.';

-- 5. Lo que ya estaba hecho antes de hoy ------------------------------------------------------

-- El que pide algo que ya se hizo, y el que otro más nuevo reemplaza. No borra
-- ningún aviso: siguen en «Avisos», ya leídos.
do $$
declare
  r record;
  v_cumplidos integer := 0;
  v_reemplazados integer;
begin
  for r in select distinct n.origen_tabla, n.origen_id
             from public.notificaciones n where n.leida_en is null and n.origen_id is not null
  loop
    v_cumplidos := v_cumplidos + public.cerrar_avisos_cumplidos(r.origen_tabla, r.origen_id);
  end loop;

  update public.notificaciones n
     set leida_en = now()
    from (select x.id, row_number() over (partition by x.usuario_id, x.origen_tabla, x.origen_id,
                                                       public.familia_del_aviso(x.origen_tabla, x.titulo)
                                          order by x.creado_en desc, x.id desc) as puesto
            from public.notificaciones x
           where x.leida_en is null and public.familia_del_aviso(x.origen_tabla, x.titulo) is not null) d
   where d.id = n.id and d.puesto > 1;
  get diagnostics v_reemplazados = row_count;
  raise notice 'Avisos que ya estaban cumplidos: %. Reemplazados por uno más nuevo: %.', v_cumplidos, v_reemplazados;
end $$;
