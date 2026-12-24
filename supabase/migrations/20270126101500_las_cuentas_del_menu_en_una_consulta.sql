-- Las cuentas del menú, en una sola consulta (supervisión del 2026-12-23, punto 8).
--
-- Al entrar, al recargar y cada vez que la pantalla se pone al día se cuenta lo
-- que espera a la persona en todo el sistema: los globos del menú y «Te toca» del
-- Dashboard. Eran entre 6 y 25 consultas cada vez, según el puesto, y cada una por
-- su cuenta: la base del plan de hoy atiende pocas a la vez, y mientras las
-- contaba, la pantalla que la persona abrió esperaba en la misma fila. DKS decidió
-- que por ahora no se paga un servidor más grande, así que se le pide menos: la
-- aplicación manda la lista de lo que cuenta ese puesto y la base contesta todo
-- junto.
--
-- De paso, dos de esas consultas mandaban en su dirección la lista de las OT
-- activas (los planos, de todas; las etapas, de las que las llevan a mano). Con
-- 500 a la vez la dirección mide cerca de 19 500 caracteres, en el borde de lo
-- que suele aceptarse, y de ahí en adelante no se contaban todas. Aquí esa lista
-- no sale de la base.
--
-- **No da ningún permiso nuevo.** Corre con la sesión de quien la llama
-- (`security invoker`): cada tabla y cada vista le devuelve lo que su RLS le
-- deja ver, y cada función que usa pide su permiso, igual que cuando la
-- aplicación las llamaba una por una. Qué cuentas lleva cada puesto lo sigue
-- diciendo la aplicación (`src/lib/datos/pendientes-globales.ts`).
--
-- Cada cuenta va en su propio bloque: la que falla sale con su `fallo` y su
-- globo dice «!», y las demás se cuentan igual. Pasados 5 segundos no empieza
-- ninguna más (`SIN_TIEMPO`): la aplicación las vuelve a pedir, en vez de que el
-- corte de los 8 segundos se lleve también las que ya estaban contadas. La que
-- el corte agarra a medias sale `CORTADA`: la aplicación la pide otra vez, al
-- final y sola, porque pudo gastarse el tiempo la de antes.
--
-- Devuelve números cuando la regla es un filtro, y filas mínimas (sin nombres ni
-- textos) cuando la regla vive en la aplicación porque la usa también la
-- pantalla que las lista (qué le toca al área en su OC, qué unidad espera
-- factura, qué RQ tiene quien mira): así el globo y la lista no se separan. Dos
-- reglas sí quedan dichas aquí y en su lista (`costo_por_cerrar` y
-- `ordenes_por_cerrar`): si cambia una, cambia la otra, y la prueba 680 lleva sus
-- casos con la cifra escrita a mano.
--
-- Una cuenta nueva: su `when` aquí —con la función entera, comparando antes el
-- md5 de la que hay en producción— y su lectura en `cuentas-del-menu.ts`. La
-- prueba `cuentas-del-menu.test.mjs` falla si una de las dos queda sin la otra.

create or replace function public.cuentas_de_mi_puesto(p_cuentas text[])
returns table (cuenta text, dato jsonb, fallo text)
language plpgsql
stable
security invoker
set search_path to 'public'
as $function$
#variable_conflict use_column
declare
  v_yo      constant uuid := public.usuario_actual();
  -- El día de la empresa, no el del servidor.
  v_hoy     constant date := (now() at time zone 'America/Lima')::date;
  v_empezo  constant timestamptz := clock_timestamp();
  v_area    uuid;
  v_cuenta  text;
  v_dato    jsonb;
  v_fallo   text;
  v_cortada boolean := false;
begin
  if v_yo is null then
    raise exception 'Ingresa al sistema para ver lo que te espera.' using errcode = 'insufficient_privilege';
  end if;

  select u.area_id into v_area from public.usuarios u where u.id = v_yo;

  -- Cada cuenta una sola vez, en el orden en que se pidió.
  for v_cuenta in
    select p.cuenta
      from unnest(p_cuentas) with ordinality as p (cuenta, lugar)
     where p.cuenta is not null
     group by p.cuenta
     order by min(p.lugar)
  loop
    v_dato := null;
    v_fallo := null;

    if v_cortada or clock_timestamp() - v_empezo > interval '5 seconds' then
      return query select v_cuenta, null::jsonb, 'SIN_TIEMPO'::text;
      continue;
    end if;

    begin
      case v_cuenta

      -- ── La orden de trabajo ──────────────────────────────────────────────

      when 'materiales_de_la_ot' then
        select jsonb_build_object(
                 'por_aprobar', count(*) filter (where m.por_aprobar),
                 'por_revisar_stock', count(*) filter (where m.por_revisar_stock),
                 'por_recibir', count(*) filter (where m.por_recibir),
                 'por_despachar', count(*) filter (where m.por_despachar))
          into v_dato
          from public.v_pendientes_materiales m;

      when 'ordenes_abiertas' then
        select jsonb_build_object(
                 'sin_cliente', count(*) filter (where o.cliente_id is null),
                 'por_aprobar', count(*) filter (where o.estado = 'BORRADOR' and not o.abierta_en_taller),
                 'del_taller', count(*) filter (where o.estado = 'BORRADOR' and o.abierta_en_taller))
          into v_dato
          from public.ordenes_trabajo o
         where o.estado in ('BORRADOR', 'APROBADA', 'PROGRAMADA', 'EN_PROCESO', 'PAUSADA', 'CONTROL_CALIDAD');

      when 'ordenes_sin_planos' then
        select to_jsonb(count(*))
          into v_dato
          from public.ordenes_trabajo o
         where o.estado in ('APROBADA', 'PROGRAMADA', 'EN_PROCESO', 'PAUSADA', 'CONTROL_CALIDAD')
           and not exists (select 1 from public.v_cumplimiento_planos p where p.orden_id = o.id and p.plano_id is not null);

      -- Solo las OT que llevan sus etapas a mano: a las demás no se les pide el plan.
      when 'plan_de_etapas' then
        select jsonb_build_object(
                 'sin_etapas', count(*) filter (where e.etapas is null),
                 'sin_programar', count(*) filter (where e.sin_fecha > 0))
          into v_dato
          from public.ordenes_trabajo o
          left join (
            select x.orden_id,
                   count(*) as etapas,
                   count(*) filter (where x.estado <> 'OMITIDA'
                                      and (x.fecha_inicio_programada is null or x.fecha_fin_programada is null)) as sin_fecha
              from public.ot_etapas x
             group by x.orden_id
          ) e on e.orden_id = o.id
         where o.estado in ('APROBADA', 'PROGRAMADA', 'EN_PROCESO', 'PAUSADA', 'CONTROL_CALIDAD')
           and o.plan_etapas_manual;

      -- La que se costea por el código de su unidad se cierra en Códigos
      -- internos; aquí, solo la que se cierra en su expediente. La de garantía y
      -- la de mantenimiento van siempre por su código («OT 2921-2026»).
      when 'costo_por_cerrar' then
        select to_jsonb(count(*))
          into v_dato
          from public.ordenes_trabajo o
          left join public.unidades u on u.id = o.unidad_id
         where o.estado in ('TERMINADA', 'ENTREGADA', 'FACTURADA')
           and o.cliente_id is not null
           and o.tipo_trabajo not in ('GARANTIA', 'MANTENIMIENTO')
           and coalesce(public.normalizar_codigo_interno(u.codigo_interno), '') in ('', 'PLANTA')
           and not exists (select 1 from public.ot_cierres_costo c where c.orden_id = o.id);

      -- Las que esperan la liberación de Tesorería o el acta, y cuántas de ellas
      -- ya salieron de la planta. Con la regla 7 quitada, la garantía y el
      -- mantenimiento solo cambian de estado y no esperan ninguna de las dos.
      when 'ordenes_por_cerrar' then
        select jsonb_build_object(
                 'sin_liberar', count(*) filter (where x.espera_acta and not x.liberada),
                 'sin_liberar_ya_salieron', count(*) filter (where x.espera_acta and not x.liberada and x.entregada),
                 'liberadas', count(*) filter (where x.espera_acta and x.liberada),
                 'liberadas_ya_salieron', count(*) filter (where x.espera_acta and x.liberada and x.entregada),
                 'entregadas_por_facturar', count(*) filter (where x.entregada and not x.espera_acta))
          into v_dato
          from (
            select o.estado = 'ENTREGADA' as entregada,
                   (o.estado = 'TERMINADA' or o.estado_segun is distinct from 'ACTA')
                     and not exists (select 1 from public.ot_entregas a where a.orden_id = o.id and a.anulada_en is null) as espera_acta,
                   exists (select 1 from public.liberaciones_tesoreria l where l.orden_id = o.id) as liberada
              from public.ordenes_trabajo o
             where o.estado in ('TERMINADA', 'ENTREGADA')
               and not (o.tipo_trabajo in ('GARANTIA', 'MANTENIMIENTO')
                        and exists (select 1 from public.reglas_entre_areas g
                                     where g.codigo = 'PERMISO_PARA_EL_ESTADO_DE_LA_OT' and g.modo = 'SE_QUITA'))
          ) x;

      when 'cambios_de_cliente' then
        select jsonb_build_object('cantidad', c.cantidad, 'primero', c.primero)
          into v_dato
          from public.cambios_de_cliente_por_enterarme() c;

      when 'cambios_de_accesorios' then
        select jsonb_build_object('cantidad', c.cantidad, 'primero', c.primero)
          into v_dato
          from public.cambios_de_accesorios_por_enterarme() c;

      -- ── El avance del taller ─────────────────────────────────────────────

      when 'reportes_por_aprobar' then
        select to_jsonb((select count(*) from public.v_ot_avance_diario d where d.revision = 'PENDIENTE')
                      + (select count(*) from public.ot_avance_resumen r where r.revision = 'PENDIENTE'))
          into v_dato;

      when 'mis_reportes_observados' then
        select to_jsonb((select count(*) from public.v_ot_avance_diario d where d.revision = 'OBSERVADO' and d.reportado_por = v_yo)
                      + (select count(*) from public.ot_avance_resumen r where r.revision = 'OBSERVADO' and r.registrado_por = v_yo)
                      + (select count(*) from public.v_flota_avance_diario f where f.revision = 'OBSERVADO' and f.registrado_por = v_yo))
          into v_dato;

      when 'reportes_sin_orden_por_aprobar' then
        select to_jsonb(count(*)) into v_dato from public.v_flota_avance_diario f where f.revision = 'PENDIENTE';

      when 'hojas_sin_reporte' then
        select to_jsonb(count(*))
          into v_dato
          from public.v_ot_avance_areas h
         where h.area_id = v_area
           and h.orden_estado in ('APROBADA', 'PROGRAMADA', 'EN_PROCESO', 'PAUSADA', 'CONTROL_CALIDAD')
           and (h.ultimo_reporte is null or h.ultimo_reporte < v_hoy);

      when 'observaciones' then
        select jsonb_build_object('todas', count(*), 'de_mi_area', count(*) filter (where o.area_id = v_area))
          into v_dato
          from public.v_ot_observaciones o
         where o.abierta;

      -- ── Diseño, calidad y garantías ──────────────────────────────────────

      when 'informes_por_revisar' then
        select to_jsonb(count(*)) into v_dato from public.diseno_informes i where i.estado = 'EN_REVISION';

      when 'evaluaciones_por_recibir' then
        select to_jsonb(count(*)) into v_dato from public.diseno_evaluaciones e where e.estado = 'ENVIADA';

      when 'evaluaciones_devueltas' then
        select to_jsonb(count(*)) into v_dato from public.diseno_evaluaciones e where e.estado = 'OBSERVADA' and e.evaluador_id = v_yo;

      when 'planos_por_recibir' then
        select to_jsonb(count(*))
          into v_dato
          from public.codigo_interno_planos(null) p
         where p.id is not null and p.codigo <> '' and p.area_id is not null
           and p.anulado_en is null and p.recibido_en is null;

      when 'verificacion_por_marcar' then
        select jsonb_build_object('pasos', coalesce(sum(v.por_marcar), 0), 'codigos', count(*), 'codigo', min(v.codigo))
          into v_dato
          from public.verificacion_por_marcar() v
         where v.codigo <> '' and v.por_marcar > 0;

      when 'codigos_con_etapas_vencidas' then
        select to_jsonb(count(*)) into v_dato from public.codigos_internos_de_diseno() c where c.codigo <> '' and c.etapas_vencidas > 0;

      -- Los que no tienen etapas van contados por como está su OT: cuál todavía
      -- las espera lo dice la aplicación, con la regla del tablero.
      when 'tiempos_de_entrega' then
        with codigos as materialized (
          select c.etapas, c.ot_estado, c.ots_abiertas, c.semaforo
            from public.tiempos_de_entrega_codigos_con_termino(null) c
           where c.codigo <> ''
        )
        select jsonb_build_object(
                 'vencidos', (select count(*) from codigos c where c.semaforo = 'ROJO'),
                 'sin_etapas', (select coalesce(jsonb_agg(to_jsonb(g)), '[]'::jsonb)
                                  from (select c.ot_estado, coalesce(c.ots_abiertas, 0) as ots_abiertas, count(*) as cuantos
                                          from codigos c
                                         where coalesce(c.etapas, 0) = 0
                                         group by 1, 2) g))
          into v_dato;

      when 'inspecciones_de_calidad' then
        select jsonb_build_object(
                 'por_revisar', count(*) filter (where c.estado = 'CORREGIDA'),
                 'por_corregir', count(*) filter (where c.puede_corregir))
          into v_dato
          from public.calidad_inspecciones_visibles(null) c;

      when 'reclamos_de_garantia' then
        select jsonb_build_object(
                 'por_abrir_ot', count(*) filter (where g.puede_enlazar),
                 'por_causa', count(*) filter (where g.puede_causa))
          into v_dato
          from public.garantias_reclamos_visibles(null) g;

      -- El que ya tiene su pendiente de Entre áreas se cuenta allí, no dos veces.
      when 'unidades_de_garantia_por_confirmar' then
        select to_jsonb(count(*))
          into v_dato
          from public.garantias_unidades_por_confirmar() g
         where g.puede_confirmar and g.reclamo is not null
           and not exists (select 1 from public.pendientes_entre_areas p
                            where p.regla_codigo = 'UNIDAD_REGISTRADA_PARA_LA_GARANTIA'
                              and p.estado = 'ABIERTO' and p.documento_id = g.reclamo);

      -- ── Requerimientos y almacén ─────────────────────────────────────────

      when 'rq_por_validar' then
        select to_jsonb(count(*)) into v_dato from public.requerimientos r where r.estado = 'PEDIDO';

      -- El que se pasa del metrado y espera su sustento o su visto todavía no es de Almacén.
      when 'rq_por_revisar' then
        with nuevos as materialized (
          select r.id from public.requerimientos r where r.estado = 'POR_ATENDER'
        ), frenados as materialized (
          select distinct m.requerimiento_id
            from public.metrado_de_requerimientos((select coalesce(array_agg(n.id), '{}'::uuid[]) from nuevos n)) m
           where m.estado in ('SIN_SUSTENTO', 'POR_AUTORIZAR', 'RECHAZADO')
        )
        select to_jsonb(count(*))
          into v_dato
          from nuevos n
         where not exists (select 1 from frenados f where f.requerimiento_id = n.id);

      when 'rq_sin_sustento' then
        with abiertos as materialized (
          select r.id, r.estado, r.tipo, r.creado_por, r.validado_en
            from public.requerimientos r
           where r.estado in ('PEDIDO', 'POR_ATENDER', 'SIN_STOCK', 'EN_ATENCION', 'LISTO_EN_ALMACEN')
        ), sin_sustento as materialized (
          select distinct m.requerimiento_id
            from public.metrado_de_requerimientos((select coalesce(array_agg(a.id), '{}'::uuid[]) from abiertos a)) m
           where m.estado in ('SIN_SUSTENTO', 'RECHAZADO')
        )
        select coalesce(jsonb_agg(jsonb_build_object('estado', a.estado, 'tipo', a.tipo,
                                                     'creado_por', a.creado_por, 'validado_en', a.validado_en)), '[]'::jsonb)
          into v_dato
          from abiertos a
          join sin_sustento s on s.requerimiento_id = a.id;

      when 'rq_por_autorizar' then
        select to_jsonb(count(*)) into v_dato from public.requerimientos_por_autorizar();

      -- Qué espera hoy cada RQ que ya pasó la revisión del stock. De a 500, el
      -- tope que acepta el recorrido.
      when 'rq_en_camino' then
        with despues as materialized (
          select r.id, r.tipo, r.area_id, (row_number() over (order by r.id) - 1) / 500 as tanda
            from public.requerimientos r
           where r.estado in ('SIN_STOCK', 'EN_ATENCION', 'LISTO_EN_ALMACEN')
        ), tandas as materialized (
          select array_agg(d.id) as ids from despues d group by d.tanda
        ), ahora as materialized (
          select distinct on (c.documento) c.documento, c.espera
            from tandas t
           cross join lateral public.recorrido_de_requerimientos(t.ids) c
           where c.situacion = 'AHORA'
           order by c.documento, c.orden
        )
        select coalesce(jsonb_agg(to_jsonb(g)), '[]'::jsonb)
          into v_dato
          from (select d.tipo, d.area_id, a.espera, count(*) as cuantos
                  from despues d
                  join ahora a on a.documento = d.id
                 where a.espera is not null
                 group by d.tipo, d.area_id, a.espera) g;

      -- Los mismos 300 más nuevos que lista `?ver=recoger`: qué se puede recoger
      -- de cada insumo lo dice la aplicación, igual en la cuenta y en la lista.
      when 'rq_de_mi_area' then
        with suyos as materialized (
          select r.id, r.estado
            from public.requerimientos r
           where r.area_id = v_area
             and r.estado in ('PEDIDO', 'POR_ATENDER', 'SIN_STOCK', 'EN_ATENCION', 'LISTO_EN_ALMACEN')
           order by r.creado_en desc
           limit 300
        ), ids as materialized (
          select coalesce(array_agg(s.id), '{}'::uuid[]) as ids from suyos s
        ), etapas as materialized (
          select a.requerimiento_id, (l.linea ->> 'item')::integer as item, l.linea ->> 'etapa' as etapa
            from ids i
           cross join lateral public.avance_de_requerimientos(i.ids) a
           cross join lateral jsonb_array_elements(a.lineas) as l (linea)
        ), salidas as materialized (
          select e.requerimiento_id, e.item, e.entregado, e.llegado
            from ids i
           cross join lateral public.entregado_de_requerimientos(i.ids) e
        )
        select coalesce(jsonb_agg(jsonb_build_object('estado', s.estado, 'lineas', x.lineas)), '[]'::jsonb)
          into v_dato
          from suyos s
         cross join lateral (
            select coalesce(jsonb_agg(jsonb_build_object(
                     'cantidad', l.cantidad, 'en_stock', l.cantidad_en_stock, 'etapa', e.etapa,
                     'entregado', coalesce(k.entregado, 0), 'llegado', k.llegado, 'sin_salida', l.sin_salida_al_entregar)), '[]'::jsonb) as lineas
              from public.requerimiento_lineas l
              left join etapas e on e.requerimiento_id = l.requerimiento_id and e.item = l.item
              left join salidas k on k.requerimiento_id = l.requerimiento_id and k.item = l.item
             where l.requerimiento_id = s.id
         ) x;

      when 'notas_por_responder' then
        select to_jsonb(count(*)) into v_dato from public.conformidad_salidas c where c.atendido_en is null;

      when 'prestamos_por_reponer' then
        select to_jsonb(count(*)) into v_dato from public.prestamos_entre_codigos p where p.estado = 'PENDIENTE';

      -- La compra se valida entera: cuenta una vez, aunque traiga diez insumos.
      when 'ingresos_por_validar' then
        select to_jsonb(count(distinct i.orden_compra_id)) into v_dato from public.ingresos_por_validar() i;

      when 'materiales_por_revisar' then
        select to_jsonb(count(*)) into v_dato from public.materiales_por_revisar();

      when 'salidas_por_cerrar' then
        select to_jsonb(count(*)) into v_dato from public.v_kardex_almacen k where k.formato_pendiente;

      -- ── Compras ──────────────────────────────────────────────────────────

      when 'compras_en_gestion' then
        select jsonb_build_object(
                 'por_programar', count(*) filter (where c.recojo = 'POR_RECOGER' and c.en_lista is not true),
                 'por_recoger', count(*) filter (where c.recojo in ('EN_RECOJO', 'RECOGIDO') or (c.recojo = 'POR_RECOGER' and c.en_lista)))
          into v_dato
          from public.compras_en_gestion() c;

      when 'guias_por_emitir' then
        select to_jsonb(count(*)) into v_dato from public.guias_por_emitir();

      when 'compras_de_mi_area' then
        select coalesce(jsonb_agg(jsonb_build_object('aprobacion', c.aprobacion, 'recibida_en', c.recibida_en,
                                                     'comprobantes', c.comprobantes, 'con_factura', c.con_factura)), '[]'::jsonb)
          into v_dato
          from public.compras_de_mi_area() c;

      -- Quién aprueba lo dice la regla de aprobación: a quien no aprueba no se le leen los documentos.
      when 'compras_por_aprobar' then
        if public.es_aprobador_compras() then
          select coalesce(jsonb_agg(jsonb_build_object('moneda', d.moneda, 'monto', d.monto, 'monto_pen', d.monto_pen)), '[]'::jsonb)
            into v_dato
            from public.documentos_por_aprobar() d
           where d.aprobacion = 'POR_APROBAR';
        else
          v_dato := '[]'::jsonb;
        end if;

      when 'facturas_por_confirmar' then
        select to_jsonb(count(*)) into v_dato from public.facturas_en_espera();

      when 'compras_sin_factura' then
        select to_jsonb(count(*)) into v_dato from public.compras_sin_factura();

      -- ── Ventas ───────────────────────────────────────────────────────────

      -- La archivada ya no espera a nadie (migración 20261210600000).
      when 'cotizaciones_por_revisar' then
        select to_jsonb(count(*)) into v_dato from public.v_cotizaciones_pdf c where c.estado = 'POR_REVISAR' and c.archivada_en is null;

      when 'cotizaciones_sin_ot' then
        select to_jsonb(count(*))
          into v_dato
          from public.v_cotizaciones_pdf c
         where c.estado = 'APROBADA' and c.archivada_en is null and c.ordenes_faltantes > 0;

      when 'mis_cotizaciones_rechazadas' then
        select to_jsonb(count(*))
          into v_dato
          from public.v_cotizaciones_pdf c
         where c.estado = 'RECHAZADA' and c.archivada_en is null and c.registrado_por = v_yo;

      when 'mis_ventas_reabiertas' then
        select to_jsonb(count(*))
          into v_dato
          from public.v_cotizaciones_pdf c
         where c.estado = 'APROBADA' and c.archivada_en is null and c.registrado_por = v_yo
           and c.reabierta_por_ot_anulada is not null;

      when 'facturacion' then
        select jsonb_build_object('por_facturar', f.por_facturar, 'por_cobrar', f.por_cobrar)
          into v_dato
          from public.facturacion_pendientes() f;

      -- Las unidades de la bandeja de Facturación, para sumar lo que les falta
      -- facturar: aparte de la cuenta, que sigue aunque esta lectura falle.
      when 'unidades_por_facturar' then
        with bandeja as materialized (
          select c.cotizacion_id, c.moneda, c.incluye_igv
            from public.cotizaciones_para_facturar() c
           where c.cotizacion_id is not null
        )
        select coalesce(jsonb_agg(jsonb_build_object(
                 'de', u.unidades, 'codigo', u.codigo_interno, 'parte', u.parte, 'facturas', u.facturas,
                 'facturado', u.facturado, 'facturado_otra_moneda', u.facturado_otra_moneda,
                 'moneda', b.moneda, 'incluye_igv', b.incluye_igv)), '[]'::jsonb)
          into v_dato
          from public.facturacion_por_unidad((select coalesce(array_agg(distinct x.cotizacion_id), '{}'::uuid[]) from bandeja x)) u
          join bandeja b on b.cotizacion_id = u.cotizacion
         where u.numero_de_unidad is not null;

      -- ── Tesorería ────────────────────────────────────────────────────────

      when 'servicios_por_pagar' then
        v_dato := to_jsonb(coalesce(public.servicios_pendientes_de_pago(), 0));

      when 'salidas_por_revisar' then
        select to_jsonb(count(*)) into v_dato from public.revisiones_de_salida_pendientes();

      -- El último pedido de cada vehículo que sigue en la planta: cuenta si Tesorería lo observó.
      when 'salidas_observadas' then
        select to_jsonb(count(*))
          into v_dato
          from (
            select distinct on (r.registro_id) r.estado
              from public.registro_vehiculo_revisiones r
              join public.registro_vehiculos v on v.id = r.registro_id and v.salida_en is null and v.anulado_en is null
             order by r.registro_id, r.creado_en desc
          ) ultimo
         where ultimo.estado = 'OBSERVADA';

      -- La que espera a Contabilidad pudo pagarse fuera (migración 20261022175000): no se le pide a Tesorería.
      -- Ni la que solo cobra lo que no llegó (migración 20270122100500): espera la nota de crédito.
      when 'facturas_por_pagar' then
        with esperan as materialized (
          select e.adquisicion_id from public.facturas_en_espera() e
          union
          select n.adquisicion_id from public.facturas_que_solo_cobran_lo_que_no_llego() n
        )
        select jsonb_build_object(
                 'vencidas', count(*) filter (where c.fecha_vencimiento < v_hoy),
                 'resto', count(*) filter (where c.fecha_vencimiento is null or c.fecha_vencimiento >= v_hoy))
          into v_dato
          from public.v_cuentas_pagar c
         where c.saldo > 0
           and not exists (select 1 from esperan e where e.adquisicion_id = c.id);

      when 'compras_con_boleta' then
        select coalesce(jsonb_agg(jsonb_build_object(
                 'cancelada', c.cancelada, 'sin_precio', c.sin_precio, 'comprobante_en_camino', c.comprobante_en_camino,
                 'factura', c.factura, 'devuelto', c.devuelto, 'pagado', c.pagado, 'de_mas', c.de_mas, 'otra_moneda', c.otra_moneda)), '[]'::jsonb)
          into v_dato
          from public.compras_con_boleta_por_pagar() c;

      when 'partes_con_boleta_por_pagar' then
        select to_jsonb(count(*)) into v_dato from public.partes_con_boleta_por_pagar() p where p.saldo > 0;

      when 'cajas_sin_cerrar' then
        select to_jsonb(count(*)) into v_dato from public.caja_del_dia(v_hoy) k where k.caja_id is not null and k.primer_dia_sin_cerrar < v_hoy;

      when 'recibos_por_honorarios' then
        select coalesce(jsonb_agg(to_jsonb(g)), '[]'::jsonb)
          into v_dato
          from (select s.estado, s.costo_estado, count(*) as cuantos
                  from public.recibos_honorarios r
                  left join public.subcontratos s on s.id = r.subcontrato_id
                 where r.anulado_en is null
                   and not exists (select 1 from public.pagos_recibo_honorarios p where p.recibo_id = r.id and p.anulado_en is null)
                 group by s.estado, s.costo_estado) g;

      when 'recibos_del_personal' then
        select jsonb_build_object(
                 'por_pagar', count(*) filter (where r.estado = 'APROBADO' and not exists (
                                select 1 from public.rxh_personal_pagos p where p.rxh_id = r.id and p.anulado_en is null)),
                 'por_aprobar', count(*) filter (where r.estado = 'POR_APROBAR'),
                 'observados', count(*) filter (where r.estado = 'OBSERVADO'),
                 'observados_mios', count(*) filter (where r.estado = 'OBSERVADO' and r.registrado_por = v_yo))
          into v_dato
          from public.rxh_personal r
         where r.anulado_en is null;

      -- Los sueldos de la oficina que registró RR. HH. y Tesorería deposita. A quien no los paga, la función le da cero.
      when 'sueldos_oficina_por_pagar' then
        v_dato := to_jsonb(public.tesoreria_sueldos_por_pagar());

      -- Si hoy se trabaja y todavía no tiene su cambio. Que el banco no cotiza el sábado lo sabe la aplicación.
      when 'falta_el_cambio_de_hoy' then
        v_dato := to_jsonb(not exists (select 1 from public.tipos_de_cambio t where t.fecha = v_hoy)
                           and coalesce(public.es_laborable(v_hoy), false));

      when 'dias_sin_cambio' then
        select to_jsonb(count(*)) into v_dato from public.dias_sin_cambio() d where d.fecha is not null;

      when 'tributos_por_aprobar' then
        select jsonb_build_object(
                 'vencidas', count(*) filter (where o.vence < v_hoy),
                 'monto_vencidas', coalesce(sum(o.monto) filter (where o.vence < v_hoy), 0),
                 'resto', count(*) filter (where o.vence >= v_hoy),
                 'monto_resto', coalesce(sum(o.monto) filter (where o.vence >= v_hoy), 0))
          into v_dato
          from public.ordenes_tributo o
         where o.estado = 'POR_APROBAR' and o.anulada_en is null;

      when 'tributos_por_pagar' then
        select jsonb_build_object(
                 'vencidas', count(*) filter (where o.vence < v_hoy),
                 'monto_vencidas', coalesce(sum(o.monto) filter (where o.vence < v_hoy), 0),
                 'resto', count(*) filter (where o.vence >= v_hoy),
                 'monto_resto', coalesce(sum(o.monto) filter (where o.vence >= v_hoy), 0))
          into v_dato
          from public.ordenes_tributo o
         where o.estado = 'APROBADA' and o.anulada_en is null
           and not exists (select 1 from public.ordenes_tributo_pagos p where p.orden_id = o.id and p.anulado_en is null);

      -- La que ya se volvió a emitir (otra vigente la nombra) no espera a nadie.
      when 'tributos_rechazados' then
        select to_jsonb(count(*))
          into v_dato
          from public.ordenes_tributo o
         where o.estado = 'RECHAZADA' and o.anulada_en is null
           and not exists (select 1 from public.ordenes_tributo n where n.corrige_a = o.id and n.anulada_en is null);

      when 'costos_de_subcontratos' then
        v_dato := to_jsonb(coalesce(public.subcontratos_costo_por_aprobar(), 0));

      when 'costos_observados' then
        select to_jsonb(count(*))
          into v_dato
          from public.subcontratos s
         where s.tipo = 'MANO_OBRA' and s.costo_estado = 'OBSERVADO' and s.estado <> 'ANULADO';

      -- Falta pagar mientras quede una persona sin su pago; la planilla sin nadie también espera.
      when 'planillas_por_pagar' then
        select jsonb_build_object('cantidad', count(*), 'falta', coalesce(sum(g.falta), 0))
          into v_dato
          from public.planillas_diarias p
         cross join lateral (
            select count(*) as personas,
                   count(*) filter (where x.pago_id is null) as sin_pago,
                   sum(x.total) filter (where x.pago_id is null) as falta
              from public.planilla_diaria_personas x
             where x.planilla_id = p.id
         ) g
         where p.anulado_en is null and (g.personas = 0 or g.sin_pago > 0);

      -- ── Recursos Humanos y los reportes ──────────────────────────────────

      -- Solo desde el mes en que la planilla reparte su ajuste a los códigos y hasta el mes pasado.
      when 'planillas_por_cerrar' then
        select to_jsonb(count(*))
          into v_dato
          from public.planillas p
         where p.tipo = 'TALLER' and p.moneda = 'PEN' and p.estado = 'BORRADOR'
           and p.periodo >= public.planilla_ajuste_desde()
           and p.periodo < date_trunc('month', v_hoy)::date;

      when 'permisos_sin_decidir' then
        select to_jsonb(count(*))
          into v_dato
          from public.rrhh_permisos_con_estado() p
         where p.fecha < v_hoy and p.por_justificar > 0 and p.reportado is not true and p.anulado_en is null;

      when 'extras_por_decidir' then
        select to_jsonb(count(*))
          into v_dato
          from public.horas_extras_por_decidir() h
         where h.por_decidir > 0 and h.cobra_con_recibo is not true;

      when 'planilla_por_enviar' then
        select to_jsonb(count(distinct h.trabajador_id)) into v_dato from public.planilla_diaria_por_enviar() h;

      -- Los que esperan el visto de Gerencia y los que esperan el de RR. HH., con la fecha del más antiguo.
      when 'reportes_por_validar' then
        select jsonb_build_object(
                 'gerencia', count(*) filter (where r.visto_gerencia_en is null),
                 'gerencia_desde', min(r.fecha) filter (where r.visto_gerencia_en is null),
                 'rrhh', count(*) filter (where r.visto_rrhh_en is null),
                 'rrhh_desde', min(r.fecha) filter (where r.visto_rrhh_en is null))
          into v_dato
          from public.reportes_diarios r
         where r.anulado_en is null and r.observado_en is null;

      when 'mis_reportes_diarios' then
        select jsonb_build_object(
                 'observados', count(*) filter (where r.observado_en is not null),
                 'de_hoy', count(*) filter (where r.fecha = v_hoy))
          into v_dato
          from public.reportes_diarios r
         where r.registrado_por = v_yo and r.anulado_en is null;

      when 'ots_de_mantenimiento' then
        select coalesce(jsonb_agg(jsonb_build_object('abierta', o.abierta, 'estado', o.estado, 'en_planta', o.en_planta)), '[]'::jsonb)
          into v_dato
          from public.mantenimiento_ots() o;

      when 'mis_informes_mensuales' then
        select coalesce(jsonb_agg(i.vence_el), '[]'::jsonb)
          into v_dato
          from public.informes_mensuales i
          join public.areas a on a.id = i.area_id and a.jefe_id = v_yo
         where i.estado = 'BORRADOR';

      -- ── Averías, trámites, seguridad y lo que siguió sin esperar ─────────

      when 'averias_por_atender' then
        select to_jsonb(count(*)) into v_dato from public.averias a where a.estado in ('REPORTADA', 'EN_ATENCION');

      when 'averias_por_confirmar' then
        v_dato := to_jsonb(public.averias_por_confirmar());

      when 'entre_areas' then
        select jsonb_build_object('me_tocan', coalesce(e.me_tocan, 0), 'hice_seguir', coalesce(e.hice_seguir, 0))
          into v_dato
          from public.pendientes_entre_areas_de_mi_puesto() e;

      -- El observado que además venció se cuenta una vez, con los vencidos.
      when 'tramites' then
        select jsonb_build_object(
                 'por_anular', count(*) filter (where t.puede_resolver_anulacion),
                 'vencidos', count(*) filter (where t.puede_actualizar and t.vencido),
                 'observados', count(*) filter (where t.puede_actualizar and t.estado = 'OBSERVADO' and not t.vencido))
          into v_dato
          from public.tramites_visibles(null) t;

      when 'mis_acciones_de_seguridad' then
        select jsonb_build_object(
                 'vencidas', count(*) filter (where a.fecha_limite < v_hoy),
                 'abiertas', count(*) filter (where a.fecha_limite >= v_hoy))
          into v_dato
          from public.ssoma_acciones a
         where a.responsable_id = v_yo and a.estado = 'ABIERTA';

      when 'seguridad' then
        select jsonb_build_object(
                 'por_clasificar', (select count(*) from public.ssoma_reportes r where r.estado = 'REPORTADO'),
                 'sin_accion', (select coalesce(max(s.sin_accion), 0) from public.ssoma_por_atender() s),
                 'vencidas_de_otros', (select count(*) from public.ssoma_acciones a
                                        where a.estado = 'ABIERTA' and a.fecha_limite < v_hoy and a.responsable_id <> v_yo))
          into v_dato;

      when 'equipos_de_proteccion' then
        select jsonb_build_object('por_asignar', coalesce(e.por_asignar, 0), 'vencidos', coalesce(e.vencidos, 0))
          into v_dato
          from public.ssoma_epp_por_atender() e;

      else
        v_fallo := 'DESCONOCIDA';
      end case;
    exception
      -- El corte de los 8 segundos (o la persona que se fue) llega como una
      -- cancelación: se contesta en el acto con lo que ya está contado.
      when query_canceled then
        v_dato := null;
        v_fallo := 'CORTADA';
        v_cortada := true;
      when others then
        v_dato := null;
        v_fallo := sqlstate || ' ' || sqlerrm;
    end;

    return query select v_cuenta, v_dato, v_fallo;
  end loop;
end;
$function$;

comment on function public.cuentas_de_mi_puesto(text[]) is
  'Lo que espera a quien pregunta, para los globos del menú y «Te toca»: una fila por cuenta pedida, con su dato o con por qué no se pudo contar. Corre con la sesión de quien la llama: no enseña nada que su puesto no pueda leer ya.';

revoke all on function public.cuentas_de_mi_puesto(text[]) from public, anon;
grant execute on function public.cuentas_de_mi_puesto(text[]) to authenticated;
