# Accesos del flujo vigente

Los permisos se validan en las acciones del servidor y en las políticas RLS.
La navegación solo oculta módulos: no concede acceso. La cuenta `ADMIN` pasa
por `public.es_admin()`; sus resultados no sirven para probar permisos de los
roles de trabajo.

Excepción: **lo que escribe Recursos Humanos no lo escribe el administrador**
(StudioGRCI, 2026-10-20: «admin solo visualizaria»). Desde la migración
`20261020167000`, las funciones que guardan, anulan o cierran algo de RR. HH.
—ficha, costo y remuneración, tareo, permisos, observaciones, pagos de la
oficina, reglas de tardanza, de horas extras y de la planilla diaria, planilla
diaria, planillas del mes, y el visto, la observación y la anulación de RR. HH. en el reporte diario—
exigen el permiso con `exigir_permiso_del_puesto`, sin el atajo de
`es_admin()`; en la aplicación, `editaComoRrhh`. El administrador ve esas
pantallas sin botones, y lee también las planillas del mes. El DNI de las cuentas, igual, desde la
`20261020165000`. Y la cuenta bancaria del personal, desde la `20261126620000`: la lee solo
RR. HH. (`rrhh.personal`), en la ficha, en su historia de `audit_log` y en «sin
cuenta» de lo que le falta a la planilla; para pagar la planilla diaria, quien la
arma o la paga. El administrador ve el sueldo y el costo, no la cuenta.

La base de producción METAL WORK (`usnbwnemfqyjjkzdizgv`) se revisó el
2026-09-29. La migración `20260928021551_administracion_gestiona_sistema_y_tesoreria`
trasladó Personal y Configuración a Administración y creó el puesto de
Tesorería; desde la migración `20261017400000` (2026-10-19) son otra vez solo
del administrador del sistema (`ADMIN`, la cuenta de StudioGRCI). Los permisos
siguientes se comprobaron en producción.

## Quién hace cada parte

| Puesto | Permisos relevantes | Qué ve o hace |
| --- | --- | --- |
| Vendedor | `tramites.ver_de_unidades` (desde la `20261126997100`: consulta los trámites de las unidades de los clientes, ver «Trámites: el Tramitador»), `cotizaciones.crear`, `cotizaciones.ver_pdf_comercial`; `garantias.registrar` (desde la `20261126991000`: registra y anula el reclamo de garantía, ver «Garantías: el reclamo del cliente») | Registra el PDF enviado al cliente y consulta su seguimiento. Al subirlo dice si el monto incluye IGV (`confirmar_igv_cotizacion`). Desde la `20261126988000`, quien registró la cotización cancela la venta que se reabrió —su OT pasó a otro comprador y allí se anuló— con «Cancelar la venta» y su motivo (`cancelar_venta_reabierta`): la cotización queda anulada, no se borra. Es la única anulación que no es de Gerencia (`cotizaciones.revisar`), y no vale con OT vigente ni con factura vigente. Desde la `20261126998600`, Gerencia tiene ese mismo botón en toda venta reabierta, por si quien la registró ya no está, y recibe el aviso de la reapertura cuando esa persona ya no tiene cuenta activa o cambió de puesto. |
| Gerencia | `tributos.aprobar` (desde la `20261230601000`: aprueba o rechaza con su motivo cada orden de pago de tributos; ver «La orden de pago de tributos»), `entre_areas.ver` (desde la `20261220100000`, solo Gerencia: consulta «Entre áreas», qué documento espera a qué responsable y hace cuántos días, y el registro de pendientes entre áreas, sin resolver nada desde ahí; ver «Entre áreas: las reglas y los pendientes»), recibe el aviso de cada OT emitida en el sistema (`ordenes.aprobar`, desde la `20261217100000`: esa OT nace aprobada y no pasa por su aprobación), `clientes.clasificacion` (desde la `20261216100000`, pedido 38 de Administración: cambia cuántas unidades en cuántos meses hacen a un cliente frecuente; la clasificación de cada cliente y su histórico los calcula la base, `clientes_historial`, y los lee quien tiene `clientes.ver` y además ve OT —`ordenes.ver` o `cotizaciones.ver_pdf_comercial`—, con las cotizaciones que su puesto ve; Supervisión general no los ve), `rrhh.objetivos_ver` (desde la `20261201200000`: consulta las funciones del MOF y los objetivos del mes de cada área, sin registrar; desde la `20261201400000`, también los informes mensuales que envía cada jefe, en «Informes del mes», sin elaborarlos), `resultados.ver` (desde la `20261128130000`: los resultados de Metal Work), `tramites.ver` y `tramites.aprobar_anulacion` (desde la `20261126997100`: consulta todos los trámites y aprueba o no su anulación), `garantias.ver` (consulta los reclamos de garantía, desde la `20261126991000`), `calidad.ver` (consulta las inspecciones de calidad, desde la `20261126700000`), `rrhh.tiempos_entrega` (consulta el tablero de tiempos de entrega de RR. HH., desde la `20261125100000`), `cotizaciones.revisar`, `cotizaciones.ver_pdf_comercial`, `costos.ver`, `asistencia.ver`, `reporte_diario.ver`, `reporte_diario.validar_gerencia`, `planilla_diaria.ver`, `codigos_internos.ver`, `codigos_internos.cerrar`, `subcontratos.ver`, `subcontratos.aprobar_costo` (desde la `20261214100000`: aprueba u observa el costo de cada subcontrato de mano de obra antes de que Tesorería pague sus recibos, en su ficha o desde «Por decidir»), `rrhh.aprobar_rxh` (desde la `20261214200000`, solo Gerencia: aprueba u observa el recibo por honorarios que RR. HH. carga para quien de la casa cobra así, en `/rrhh/recibos-por-honorarios` o desde «Por decidir»; ve la ficha con el RUC y el monto fijo en la hoja de la persona, sin cargar ni corregir), `tesoreria.ver_documentos`, `adquisiciones.ver`, `produccion.aprobar_sin_orden`, `ordenes.anular`, `almacen.ver`, `compras.ver`, `diseno.revisar`, `produccion.cualquier_area`, `equipos.ver`; desde la `20261126310000`, para consultar sin registrar: `codigos_internos.seguimiento`, `codigos_internos.gasto`, `configuracion.ver`, `diseno.ver_informes`, `diseno.ver_materiales`, `diseno.ver_dxf`, `requerimientos.ver_metrado`, `compras.ver_gestion`, `tesoreria.ver_caja`, `tesoreria.ver_tipo_cambio` (y ya no `proveedores.editar`); desde la `20261126100100`, `averias.ver` (consulta las averías de equipos sin anularlas), `evaluaciones.evaluar` (desde la `20261215100000`: evalúa el desempeño de la gente a su cargo y lo envía a RR. HH.; ve solo las suyas) | Consulta la asistencia, las tardanzas (cuántas y qué porcentaje le toca a cada persona, sin el monto en soles) y las observaciones y amonestaciones del personal (`/rrhh/observaciones`), sin cuentas bancarias ni el costo de cada persona; los permisos y cuánto falta justificar los consulta en `/rrhh/permisos`, sin registrar ni justificar: el costeo por código interno es solo de RR. HH. Aprueba o devuelve la cotización PDF con observaciones. Desde la migración `20261027200000` (DKS, 2026-10-27: «gerencia no tiene porque subir ot si no es administracion») la aprueba **con un toque**, sin código, sin OT y sin PDF: el aviso pasa a Administración, que le da su código interno y sube su OT. Del 2026-10-16 a esa migración la aprobaba con el código y la OT en una sola ventana (`aprobar_cotizacion_con_ot`, migración `20261016900000`), que desde la `20261027201000` ya no está disponible para ninguna cuenta; tampoco sube a `adjuntos-ot` por `cotizaciones.revisar`. La corrección de una que ya tiene OT se aprueba igual, con un toque, y sigue con su código y su OT. Ve el costo de cada OT en el tablero, el expediente y la pestaña Costos, sin registrar ni aprobar gastos (migración `20261001090000`). Ve el margen de cada carrocería en soles y sin IGV (`margen_ot`) y confirma si una cotización incluye IGV. Ve el precio del almacén y la merma de cada OT, pero no los fija: esos permisos (`almacen.valorizar`, `diseno.merma`) son solo de Logística y Diseño (migración `20261001120000`). Ve y fija el presupuesto de costo de cada OT (`fijar_presupuesto_ot`, migración `20261001170000`): por defecto el precio sin IGV ÷ 1.15, la utilidad estándar de la casa. Desde la `20270121100000` nadie lo cambia, tampoco Administración, mientras el costeo del código de la OT esté cerrado: Gerencia lo reabre primero. Fija la regla de aprobación de compras (ver «Compras y almacén» abajo). Cierra y reabre el costeo de cada código interno al entregar la unidad (`codigos_internos.cerrar`, migración `20261017300000`): el costo y el margen de ese día quedan congelados, solo con todo completo y con algo costeado, y escribiendo cómo y cuándo se entregó la unidad; reabrirlo pide motivo y deja el cierre anterior como evidencia. El presupuesto que fija en una OT con código pasa a ser el presupuesto de su código. Su menú, desde el 2026-10-15: Dashboard y Códigos internos arriba; Cotización, Aprobación de compras y Reporte diario por aprobar; y, para consultar, Cuentas por cobrar y Cuentas por pagar (ver «El menú de cada puesto»). Desde el 2026-11-25 su menú muestra, por área y debajo de lo que espera su visto, todas las pantallas que su permiso le deja leer (50 entradas con Por decidir, desde el 2026-11-26; 49 sin ella: 48 desde la `20261126310000`, con Reportes de seguridad de SSOMA, y Averías desde la `20261126100100`, `MENU_POR_PUESTO.GERENTE` en `src/lib/navegacion.ts`): la planilla diaria, las horas extras, los subcontratos, las tardanzas, las observaciones, los proveedores, la asistencia, Personal (sin cuentas), las OC, las OS, el kardex, el padrón de equipos y las demás. Las consulta sin registrar, y no le cuentan pendientes ni cifras, salvo Tiempos de entrega, Adquisiciones, Cuentas por cobrar, Cuentas por pagar y Gastos del mes, que ya estaban en su menú: sus globos siguen siendo lo que espera su visto. Desde la migración `20261126310000` (StudioGRCI, 2026-11-25: «en gerencia general verdad quieren ver todo todas las pantallas») consulta once pantallas más, en lectura: Seguimiento por código, Materiales por código y Gasto por código interno (`codigos_internos.seguimiento` y `codigos_internos.gasto`), Carrocerías, Insumos por autorizar (`requerimientos.ver_metrado`: lo que pide cada RQ de más, sin dar el visto), Materiales (`diseno.ver_materiales`, sin agregar ni corregir), el Informe semanal de Diseño (`diseno.ver_informes`, sin llenarlo ni aprobarlo), los Archivos DXF (`diseno.ver_dxf`, los descarga sin subir ni quitar), Gestión de compras (`compras.ver_gestion`, sin programar recojos), Caja diaria (`tesoreria.ver_caja`: saldos, movimientos y cierres, sin registrar, transferir, cerrar ni corregir) y Tipo de cambio (`tesoreria.ver_tipo_cambio`, sin registrarlo); Configuración (`configuracion.ver`) la abre por su dirección, sin que vaya en el menú. Proveedores queda en consulta: la misma migración le quita `proveedores.editar`. Las siete pantallas que repiten otra (Planos de diseño, Materiales de diseño, Etapas, Planos, Subcontratos del área, Requerimientos por unidad y Recojos) no van en su menú, y Personal sigue fuera, con los datos reservados. Desde la migración `20261016800000` consulta las **cuentas por cobrar y por pagar** de Tesorería, sin registrar cobros ni pagos: las facturas de venta con sus cobros y vouchers (las veía ya con `tesoreria.ver_documentos`) y cada factura de compra con sus OC, si calza, su saldo, su PDF y cada pago con su voucher (`adquisiciones.ver`, que le faltaba: sin él la pantalla le salía sin facturas aunque las hubiera). Con el mismo permiso abre Adquisiciones (`/adquisiciones`) en lectura. Con `tesoreria.liberar`, en Cuentas por cobrar ve también las salidas de vehículos por revisar y puede responderlas; el aviso le sigue llegando solo a Tesorería. Consulta los reportes diarios de todos los supervisores con sus fotos (`/reportes-diarios`, migración `20261014180000`), sin el estado del costeo y sin anularlos. Desde la migración `20261014201000` les da su **visto bueno de Gerencia** o los **observa** con su motivo (`validar_reporte_diario`, `observar_reporte_diario` con `GERENCIA`); validado por las dos áreas, ya no se observa. Consulta la **planilla diaria** y las **horas extras** (`planilla_diaria.ver`, migración `20261014202000`) sin las cuentas bancarias ni la remuneración de cada persona, y sin decidir ni pagar nada; las reglas con que paga, sin cambiarlas (ver «Las reglas de la planilla diaria»). Desde la migración `20261014220000` ve **todos los códigos internos del sistema** (`/codigos-internos`, `codigos_internos.ver`; hasta el 2026-10-19 solo Gerencia, desde la migración `20261017400000` también Administración, en lectura y sin cerrar el costeo): por cada código, dónde aparece, su avance según los reportes diarios vigentes y su costeo separado en mano de obra (tareo con costo; las horas de quien no tiene costo mensual salen aparte, sin sumar), materiales salidos del almacén (con su precio o «sin precio») y compras, que se muestran sin IGV y no se suman al total. Desde la migración `20261015180000` también ve las **órdenes de servicio** de cada código: la aprobada suma al costo del código, sin IGV y en su moneda (el servicio no pasa por el almacén); la que espera a Gerencia se muestra aparte y no suma; la rechazada y la anulada no aparecen. Desde la migración `20261016100000` también ve los **subcontratos** de cada código: cada recibo por honorarios vigente suma al costo por su monto bruto, pagado o no, y se marca el que espera el pago de Tesorería; el anulado no aparece. Desde la `20261210610000` la **mano de obra subcontratada** (los subcontratos de mano de obra de RR. HH.) va aparte, con `codigos_internos.ver` (`codigos_internos_mano_obra_subcontratada`): suma lo pactado desde que se registra; sus recibos dicen qué está pagado y qué por pagar, y lo pactado sin recibo va como «Sin recibo». Si los recibos pasan lo pactado, cuentan los recibos; terminado, lo facturado; anulado, nada. Los de Administración quedan como «Otros subcontratos». También ve lo **facturado y lo cobrado** de cada código y, en la pestaña «Factura y cobro», la cotización aprobada y cada factura de venta con sus cobros y vouchers, sin registrar ni anular nada (`facturas_venta` y `cobros_factura_venta`, con `cotizaciones.ver_aprobadas`, migración `20261015124000`). Ve las horas de cada persona por código, nunca su costo mensual ni su cuenta (`codigos_internos_resumen`, `codigos_internos_servicios`, `codigos_internos_subcontratos`, `codigo_interno_costeo`, `_avance`, `_personal`, `_compras`, `_documentos`). Desde la migración `20261021100000` la lista, su detalle y su Dashboard leen el resumen, los servicios, los subcontratos, el costo, el avance y lo de Diseño en una sola lectura (`codigos_internos_lista`, que no salta ningún permiso: cada función exige el suyo). Avisa de los códigos que se escriben casi igual. La OT y la cotización solo aparecen si la unidad de Unidades lleva el código. Consulta los subcontratos, sus recibos y sus pagos (`subcontratos.ver`, migración `20261015221000`), sin registrar ni pagar. Desde la migración `20261020110000` ve, en el costeo de cada código y en Gastos del mes, el **sueldo de la oficina** de cada mes sumado y sin nombres (`gastos_del_mes_oficina`, con `costos.ver`), y abre Gastos del mes desde Contabilidad. Lo ve quien ve los costos, también Costos y Materiales y Supervisión general, porque el costo de cada código ya lo lleva dentro y el costeo es el mismo para todo puesto (decisión de DKS, 2026-10-20). Con una o dos personas en la oficina ese total deja adivinar un sueldo. El costo de cada persona sigue siendo solo de RR. HH. Desde la migración `20261020120000` ese sueldo es lo que RR. HH. registró como pagado a la oficina (`oficina_pagos`, que solo lee `rrhh.personal`), y Gastos del mes avisa, sin decir a cuántas personas, si faltan pagos en el mes (solo cuenta hasta hoy). Desde la migración `20261020110000` no cierra el costeo de un código con horas en el mes en curso hasta que el mes termine, y desde la `20261020120000` tampoco mientras falten pagos de la oficina en un mes en que el código tuvo horas; desde la `20261026210000`, tampoco mientras falte cerrar la planilla de taller de un mes ya terminado (desde noviembre de 2026, `20261026230000`) en que el código tuvo horas, porque su ajuste es parte de la mano de obra. Los pagos no pasan por `audit_log`, que Gerencia lee. Desde la migración `20261020160000` (decisión de DKS del 2026-10-20) tiene `produccion.aprobar_sin_orden`: aprueba u observa los reportes de los **trabajos sin orden** (`/avance/trabajos`, en su menú «Por aprobar»), y solo esos; las hojas de las OT se aprobaban en la OT con `produccion.aprobar_reportes`, que Gerencia no tiene; desde la `20261026160000` Administración tampoco (DKS: «los reportes ya están en Supervisión», el reporte diario por código). No borra reportes: aprueba u observa. El reporte ya aprobado no lo borra nadie salvo el administrador. No lee el costo por hora ni el DNI de nadie (migración `20261020163000`): tampoco en la auditoría, donde las filas viejas de `usuarios` que los llevan piden el mismo permiso que la tabla reservada. Desde la migración `20261020206000` (decisión de StudioGRCI del 2026-10-20: «Quitar, menos anular») **no registra**: se le quitaron `almacen.recibir`, `almacen.despachar`, `compras.crear`, `requerimientos.crear`, `diseno.planos` y `produccion.actividades`, que traía de cuando hacía de todo. Conserva `ordenes.anular` (sigue anulando una OT), `almacen.ver` y `compras.ver` (consulta el kardex y las compras sin botones), `diseno.revisar` (lee la lista de planos de cada OT) y `produccion.cualquier_area` (ve las hojas y los materiales de las tres áreas, y las versiones y archivos de los planos ya aprobados). Desde esa misma migración `cualquier_area` ya no deja escribir sin `produccion.actividades`: Gerencia no confirma la recepción de un plano, no quita archivos ajenos de una OT ni corrige o quita las fotos de un reporte. Tampoco confirma la salida a portería (`confirmar_salida_porteria` pide `ordenes.entregar` o `produccion.actividades`). No da de alta un trabajo sin orden; el catálogo de materiales, la gestión de recojos, el informe semanal de Diseño y las carrocerías los vuelve a abrir desde la `20261126310000`, en consulta y sin registrar. No recibe los avisos del almacén, de Logística, de Diseño ni de quien carga actividades. Desde la migración `20261126460000` (plan 12, entrega 12.2) lee en «Decisiones tomadas» (`/por-decidir/decisiones`) lo que su puesto aprobó, devolvió, anuló, dio por visto o cerró, mes por mes, con su código interno y sin montos (`decisiones_tomadas`, `security definer`: cada puesto lee solo lo que decidieron las cuentas de su puesto, y la piden `cotizaciones.revisar` o `codigos_internos.cerrar`, la misma puerta que «Por decidir»). Desde la `20270110110000` salen ahí también las órdenes de tributos, el costo de los subcontratos de mano de obra, los recibos por honorarios del personal y la anulación de los trámites, con cada devolución aunque su puesto ya lo haya vuelto a pedir. Al aprobar o rechazar una cotización dice qué versión vio: si Ventas la corrigió entretanto, no se decide nada y la tarjeta ofrece ver la de ahora; la corregida antes de revisarse le deja un aviso (`20270110100000`). Desde la `20261126998600` (StudioGRCI, 2026-11-26: «Sí, también Gerencia») tiene «Cancelar la venta» en toda venta que se reabrió —su OT pasó a otro comprador y allí se anuló—, con las mismas condiciones que quien la registró (aprobada, sin OT vigente ni factura vigente, y con su motivo: `cancelar_venta_reabierta`); si esa persona ya no la puede cancelar (no tiene cuenta activa, o cambió a un puesto sin `cotizaciones.crear`), la tarjeta se lo dice, sube entre lo que le toca y el aviso de la reapertura le llega a Gerencia: al reabrirse, o cuando esa cuenta se da de baja o cambia de puesto (`trg_usuario_deja_su_venta_reabierta`). Cancelada la venta, esos avisos se dan por leídos. Gerencia Comercial no la cancela. Desde la `20261212150000` recibe el aviso de cada préstamo entre códigos de Almacén (lo separado para un código que sale para otro, con su motivo) y consulta «Préstamos entre códigos» (`/almacen/prestamos`, con `almacen.ver`) sin registrar la reposición ni anular. |
| Gerencia Comercial | `tramites.ver_de_unidades` (desde la `20261126997100`: consulta los trámites de las unidades, como el Agente de Ventas), `clientes.ver`, `cotizaciones.ver_pdf_comercial`, `ordenes.listar`, `ordenes.ver`; `garantias.registrar` (desde la `20261126991000`: registra y anula el reclamo de garantía, como el Agente de Ventas) | Desde la migración `20261125200000` (StudioGRCI, 2026-11-25: «Gerencia comercial con vinculacion de ventas»), área GCO, cuenta `gerencia.comercial@metalworkperusac.com`. Sigue el trabajo del Agente de Ventas sin registrarlo: ve cada cotización con su precio y el visto de Gerencia General, los clientes y sus unidades, y las OT con su documento comercial (`veCotizacionEnOt`). No registra ni corrige clientes ni cotizaciones y **no aprueba**: eso sigue siendo de Gerencia General. En su dashboard, las cifras de Ventas son de todo el equipo, no «las que subiste». Como Gerencia General, puede anotar una observación en la bitácora de la OT (`ordenes.ver`). Comprobado con su cuenta en la base local (check 460: ve la cotización y la OT, no la aprueba ni la rechaza) y con clic en el banco (`probar-gerencia-comercial-y-de-produccion.mjs`: de la cotización a su OT, con el documento comercial a la vista). |
| Gerencia de Producción | `reporte_diario.ver`, `reporte_diario.validar_gerencia`, `codigos_internos.seguimiento`, `produccion.ver`; `rrhh.tiempos_entrega` (el tablero de tiempos de entrega, en su grupo «Avance»); `diseno.ver_ficha_tecnica` (desde la `20261203300000`), `evaluaciones.evaluar` (desde la `20261215100000`: evalúa el desempeño de la gente a su cargo y lo envía a RR. HH.; ve solo las suyas) | Desde la migración `20261125200000` (StudioGRCI, 2026-11-25: «gerencia de produccion quien valida el avance»), área GOP, cuenta `gerencia.produccion@metalworkperusac.com`. Da el **visto de Gerencia** al reporte diario de cada supervisor (`validar_reporte_diario` con el lado `GERENCIA`); Gerencia General lo conserva y vale el primero que lo da. El visto de RR. HH. no. Sigue cada código por sus etapas, planos y avance en `/seguimiento`, sin costo, precio ni margen (`codigos_internos_costo` lo rechaza), y no ve las cotizaciones, los clientes ni las OT; desde la `20261223100000`, solo la cotización aprobada de cada unidad sin nada comercial, en la sección «Cotización aprobada» del código (ver «Visibilidad de documentos»). Con `produccion.ver` abre además por su dirección las fotos del avance y los trabajos sin orden, en lectura. En «Reporte diario» filtra «Falta Gerencia»; si otra Gerencia ya dio el visto, la pantalla dice de quién es y no lo cambia. Comprobado con su cuenta en la base local (check 460) y con clic en el banco. Desde la migración `20261203300000` (StudioGRCI, 2026-12-03: «Sí, también la Gerencia») ve, en la sección «Ficha técnica» de cada código de unidad de `/seguimiento`, la **ficha técnica de la unidad** —las medidas generales y las vistas que Diseño adjunta a la OT— y abre cada archivo (`/ficha-tecnica/{id}`), en solo lectura, con el permiso `diseno.ver_ficha_tecnica`, que solo tiene este puesto (`puede_ver_ficha_tecnica()`). Sigue sin ver la OT ni su PDF, y no adjunta ni quita la ficha. Almacén y la Supervisión general, que siguen los códigos con `codigos_internos.seguimiento`, no la ven. Comprobado con su cuenta en el check 542 y con clic en el banco (`probar-ficha-tecnica-visible.mjs`). |
| Administración | `ordenes.entregar` (desde la `20261221100000`, plan de áreas independientes, entrega 2: registra el acta de conformidad de la OT, avisa a portería y deja la constancia de la salida física, y desde la `20270120100000` anula con su motivo la que se registró mal, mientras la regla 33 de «Entre áreas» esté quitada; ver «La OT avanza sola: el estado, el inicio y el acta»), `ordenes.crear` también emite la OT en el sistema desde la cotización aprobada (desde la `20261217100000`, plan de las OT en el sistema, entrega 1: en `/ordenes/crear`, el número sale de la serie, la ficha técnica parte de la plantilla de la carrocería y el PDF sale sin precios ni forma de pago; nace aprobada y la ficha la lee quien ve la OT; desde la `20261218100000`, mientras el taller no empiece —sin avance en la OT, sin reporte diario ni etapa empezada de su código, sin visto bueno—, la corrige ella misma con «Corregir la ficha» y su motivo (`corregir_ficha_de_la_ot`): versión nueva con su PDF, la anterior en `ot_ficha_correcciones` y en el Historial, y aviso a Diseño, al taller y a Gerencia; los accesorios de esa OT ya no se agregan ni se quitan por la ficha de taller, y el PDF de cada versión no se quita; desde la `20261229100000` (entrega 3, parte 3), **con el taller ya empezado cambia los accesorios** con «Cambiar accesorios» (`cambiar_accesorios_de_la_ot`, con `ordenes.crear`, mientras la OT no esté entregada, facturada ni anulada): agrega, quita o cambia cualquiera —el que tiene el visto bueno del taller también: si cambia, lo pierde y queda «Por revisar» en la ficha de taller (`ot_accesorios.vuelve_a_revisarse_desde`) hasta que se lo vuelvan a dar; si ese visto bueno es lo único que el taller registró, no se cambia por ahí, porque la OT volvería a «Aprobada»—, la ficha pasa a otra versión con su PDF y cada área que trabaja la unidad (las mismas del cambio de cliente; de Ventas, solo quien hizo la cotización) recibe el aviso y marca «Enterado» (`marcar_enterado_de_los_accesorios`); el cambio lo leen la oficina, quien ve la OT y cada área que se alinea (`puede_ver_cambio_de_accesorios`), y Logística y los demás vendedores, que tienen `ordenes.ver`, lo leen sin aviso ni «Enterado»; desde la `20261219100000`, parte 3 de esa entrega, la **orden sin cotización** (`/ordenes/nueva`: garantía, reparación, trabajo directo) también se hace en el sistema con `crear_ot_sin_cotizacion_en_el_sistema`: el número sale de la serie, la ficha parte de la plantilla de la carrocería si es una fabricación o lleva la descripción del trabajo si se deja en blanco, y el PDF lo arma el sistema sin precios; nace en borrador y Gerencia la aprueba como siempre, su ficha se corrige igual mientras espera, y «Subir el PDF de su papel», con el número del papel, sigue en la misma pantalla por si pasa algo), `rrhh.ver_rxh` (desde la `20261214200000`, pedido 14: consulta en `/rrhh/recibos-por-honorarios` los recibos por honorarios del personal de la casa, con su pago, y descarga su reporte por año, mes, semana o día en Excel y PDF, sin marcar, cargar, anular ni aprobar), `clientes.clasificacion` (desde la `20261216100000`, pedido 38 de Administración: cambia cuántas unidades en cuántos meses hacen a un cliente frecuente; la clasificación de cada cliente y su histórico los calcula la base, `clientes_historial`, y los lee quien tiene `clientes.ver` y además ve OT —`ordenes.ver` o `cotizaciones.ver_pdf_comercial`—, con las cotizaciones que su puesto ve; Supervisión general no los ve), `proveedores.ver_cuentas` (desde la `20261212140000`: la cuenta de cada proveedor en la orden de servicio, que consulta en `/compras/servicios` con su control documental), `proveedores.oficina` (desde la `20261212100000`: el padrón de proveedores de Administración, sin cuentas bancarias), `compras.directa_area` (desde la `20261204420000`: la OC directa de su área), `tramites.ver` (desde la `20261126997100`: consulta todos los trámites, sin registrar), `garantias.atender` (desde la `20261126991000`: abre y enlaza la OT de garantía del reclamo, o lo cierra como «No procede»), `cotizaciones.ver_pdf_comercial`, `cotizaciones.liberar_tesoreria`, `ordenes.crear`, `ordenes.editar`, `codigos_internos.ver`, `produccion.aprobar_sin_orden` (antes `produccion.aprobar_reportes`, hasta la `20261026160000`), `clientes.crear` (desde la `20261026160000`), `ordenes.revisar_taller`, `costos.gastos_generales`, `asistencia.ver`, `requerimientos.administracion`, `compras.crear`, `compras.ver`, `proveedores.ver`, `subcontratos.gestionar`, `almacen.stock` (desde la `20261020195000`), `ordenes.pausar` (desde la `20261126337000`), `evaluaciones.consultar` y `evaluaciones.evaluar` (desde la `20261215100000`: consulta las evaluaciones enviadas de todas las áreas y baja sus reportes; evalúa a la gente de su oficina) | Desde la migración `20261015162000` lleva el **requerimiento de Administración** (`RQA`, lo de oficina): lo registra, Almacén lo revisa insumo por insumo y ella hace la OC de lo que falta (ver «Los dos requerimientos y la revisión por insumo»). Consulta la asistencia, las tardanzas (cuántas y su porcentaje, sin el monto en soles) y las observaciones y amonestaciones del personal, sin cuentas bancarias ni costos; los permisos los abre por su dirección (`/rrhh/permisos`), sin registrar ni justificar. Desde la migración `20261027200000` (DKS, 2026-10-27) **da el código interno y sube la OT** de la cotización que Gerencia aprobó (`cargar_codigo_y_ot_de_cotizacion`, con `ordenes.crear`): le llega el aviso «Cotización aprobada: falta su código y su OT» y, en la tarjeta de la cotización, «Dar código y cargar la OT» pide el código (uno nuevo, o uno que ya es de ese cliente), el número de la OT del papel, el tipo, el chasis, la fecha de entrega al cliente (desde la `20261126330000` puede ir vacía) y el PDF de la OT; la base crea la unidad, la OT aprobada con su PDF y los avisos a Diseño, a Producción y a Ventas juntos, o nada. No cambia el estado de la cotización: aprobarla sigue siendo de Gerencia. Del 2026-10-16 a esa migración lo hacía Gerencia al aprobar (`aprobar_cotizacion_con_ot`, cerrada desde la `20261027201000`); la emisión de antes (`emitir_orden_de_cotizacion`) sigue cerrada para `authenticated`. Ya no la libera a Tesorería, que ve toda cotización aprobada. Arriba de la lista de OT ve «Por completar» (`pendientes_de_las_ot`, con `ordenes.crear`, desde la `20261126330000`): la cotización aprobada sin OT y la OT abierta sin código interno o sin fecha de entrega, con sus días en espera. Revisa reportes y OT abiertas por el taller. Consulta los gastos del mes (`/costos/gastos-generales`), con lo que se va gastando en el año, el mes, la semana y el día, el comprobante de cada pago y su reporte en Excel o PDF; desde la migración `20261212130000` (observaciones de Administración, pedido 15) los registra Tesorería con su comprobante y ella ya no (`registrar_gasto_general` y `anular_gasto_general` quedan cerradas a `authenticated`). En la pestaña Costos de la OT, los trámites de placas y la comisión de venta. Con `costos.ver` y `tesoreria.tipo_cambio` ve el costo y el margen, registra el tipo de cambio y cierra el costo de una OT terminada sin código interno; la que tiene código se costea por su código y ese costeo lo cierra Gerencia en Códigos internos (`codigos_internos.cerrar`, migración `20261017300000`). También fija el presupuesto de costo de una OT, con motivo. Hasta el 2026-12-12 recibía la evaluación de desempeño que le enviaba Diseño (`administracion.recibir_evaluacion`, que desde la `20261215100000` no tiene ningún puesto). **Desde el 2026-12-12 (migración `20261215100000`) ya no la recibe ni la devuelve**: lo hace Recursos Humanos (`evaluaciones.recibir`). Administración consulta las enviadas de todas las áreas y baja sus reportes en Excel o PDF (`evaluaciones.consultar`), y evalúa a la gente de su oficina (`evaluaciones.evaluar`). Desde el 2026-10-01 (migración `20261001213000`), de Preparación técnica solo le llega la evaluación: el informe semanal de Diseño ya no le llega. Su menú tampoco lleva Valorización del almacén (es de Logística; la pantalla tampoco la acepta) ni Unidades ni Carrocerías, que lleva Diseño e Ingeniería; de Recursos Humanos lleva solo Tardanzas y Observaciones, como Gerencia (`MENU_POR_PUESTO` en `src/lib/navegacion.ts`). Ya no corrige el catálogo de carrocerías ni sus medidas; sí da de alta la carrocería que falta al cargar una OT (`ordenes.crear`). Llena la ficha de taller de cada OT —medidas, accesorios, repuestos y pasos de verificación— con `ordenes.editar` (migración `20261001222000`); los vistos buenos de los pasos siguen siendo de Supervisión. Comprobado con el rol real en producción el 2026-10-02. Revisa los reportes del taller en la pestaña «Taller y fotos» de la OT, que ve con todas las áreas: los aprueba u observa, pero no los corrige (migraciones `20261002090000` y `20261002091000`; hasta entonces el RLS se los escondía y, en el flujo nuevo, el disparador del taller le rechazaba la aprobación). Comprobado con el rol real en el banco local y, la lectura, en producción el 2026-10-02. Desde la migración `20261015221000` lleva los **subcontratos** (`/subcontratos`): el padrón de subcontratistas, cada subcontrato por código interno y sus recibos por honorarios, que Tesorería paga; ve el pago y su voucher (ver «Subcontratos y recibos por honorarios»). Desde la migración `20261017100000` cada subcontrato nuevo dice para qué área va, Producción o Acabados, y su supervisor lo ve. Desde la migración `20261017300000` el costo que ve de una OT con código, en el Dashboard, el expediente y la ficha de la unidad, es el de su código (`codigos_internos_costo`, por `costos.ver`), el mismo de Gerencia; los gastos del mes que registra y los trámites, comisiones y viáticos que aprueba en la pestaña Costos de la OT entran a ese costo. Desde la migración `20261017400000` (2026-10-19) **ya no administra el sistema**: `usuarios.gestionar`, `configuracion.ver` y `configuracion.editar` pasaron de Administración al puesto ADMIN, el administrador del sistema (entra por `es_admin()` y no los necesita, pero así la tabla dice de quién son); ningún otro puesto tiene `usuarios.gestionar`, Diseño conserva `configuracion.ver` por las plantillas de la ficha y Gerencia lo tiene desde la `20261126310000` para consultar la configuración sin cambiarla, así que no da de alta cuentas ni cambia puestos, estados o claves, no lee la empresa ni las series y no toca el calendario, las áreas ni los catálogos de Configuración; eso queda para el administrador del sistema. Gana **Códigos internos en lectura** (`codigos_internos.ver`): la lista y el detalle de cada código con su avance, costeo, compras, documentos y planos; el costo y el margen son los mismos que ya veía en su Dashboard, y cerrar o reabrir el costeo sigue siendo de Gerencia. Desde la migración `20261017401000` su requerimiento se puede cargar a **todos los códigos activos** (ver «Los dos requerimientos y la revisión por insumo»), y la ficha de TODOS LOS ACTIVOS en Códigos internos dice a dónde fue: cuánto le tocó a cada código cada mes y lo que espera (`codigo_interno_reparto_a_todos`, con `codigos_internos.ver`). Desde la migración `20261017402000` la **orden sin cotización** (`/ordenes/nueva`) se registra con su PDF o no se registra (`registrar_orden_sin_cotizacion`, juntas o nada; el `insert` directo en la tabla queda solo para el administrador del sistema), y en el resumen de una orden sin cotización puede subir el PDF que le falte. Desde la migración `20261021110000` esa orden lleva **el número de su papel**, como la de cotización: «2922» toma el año en curso, «2922-2026» entra tal cual, no se repite con ninguna otra OT y la serie del sistema salta por encima de él (check 414). El PDF de la OT lo sigue viendo `puede_ver_pdf_ot` (Diseño y Supervisión de Producción, Maestranza y Acabados) y, además, quien lo subió: Administración ve el PDF de la orden que registró; Gerencia y los demás puestos no lo abren, pero el resumen de la orden les dice si ya lo tiene (`orden_tiene_pdf`), para aprobarla sabiendo que el papel está. En Storage, quien subió un archivo de la orden lo ve aunque ninguna fila lo nombre: si la base rechaza la orden, el PDF que ya viajó se quita en vez de quedar suelto (check 398). La orden no se queda sin su último PDF, venga o no de una cotización: se sube el correcto y después se quita el viejo. Desde la migración `20261020110000` registra los gastos del mes **solo por horas** (`registrar_gasto_general` ya no acepta tasa ni partes iguales; los registrados así antes se siguen repartiendo igual) y ve en Gastos del mes entre qué unidades se reparte cada mes y el sueldo de la oficina sumado, sin nombres (`gastos_del_mes_reparto`, `gastos_del_mes_oficina`). Desde la migración `20261020160000` ve y aprueba los **trabajos sin orden** (`/avance/trabajos`, en su menú): la unidad, sus reportes y sus fotos se leen con `produccion.aprobar_reportes` (desde la `20261026160000`, con `produccion.aprobar_sin_orden`, como Gerencia), sin abrirle el resto de Producción (`produccion.ver`). Comprobado con el rol real en el check 403. Desde la migración `20261021120000` **da por terminada la garantía** (`dar_por_terminada_la_garantia`, con `ordenes.editar`): en la cabecera de una OT de garantía aprobada, cuando el taller avisa, con una nota opcional. La OT no cambia de estado ni pide etapas; queda anotado quién y cuándo, a Requerimientos le llega el aviso si el vehículo está en la planta, y con el visto de Tesorería el vehículo sale. Gerencia y los demás puestos ven si está terminada, sin el botón; la tabla `ot_garantia_terminada` no se escribe directo (check 416). Desde la migración `20261026160000` (DKS, 2026-10-26): **ya no emite OC directas ni órdenes de servicio**; con `compras.crear` hace solo la OC de su RQA (desde la `20261204420000`, StudioGRCI, 2026-12-04, también la OC directa de su área, por `compras.directa_area`: ver «La OC directa de las áreas administrativas») (la base lo exige al cerrar la transacción, `trg_compra_de_administracion_es_de_su_rqa`, y `fn_servicio_no_es_de_administracion`; en la aplicación, `compraComoLogistica`). Los avisos de Logística que van a `compras.crear` ya no le llegan: pagos (`notificar_a_permiso`), lo devuelto al proveedor (`avisar_a_permiso`) y el stock bajo (`fn_avisar_stock_minimo`) saltan a quien tiene `requerimientos.administracion`. Registra clientes, unidades y contactos (las políticas y `guardarUnidad` aceptan `clientes.crear` o `clientes.editar`; el alta de una unidad desde la pantalla caía para todos los puestos por `fn_unidad_no_es_todos_los_activos`, que ahora corre como dueño). Tampoco anexa ni anula documentos de las OC de Logística ni da por no repuesto lo que se le devolvió al proveedor (`trg_administracion_documento_de_su_rqa`, `trg_devolucion_de_compra_de_su_rqa`). El aviso de cada evaluación de desempeño enviada (`trg_evaluacion_diseno_avisa`) ya no le llega desde la `20261215100000`: va a Recursos Humanos. Ya no aprueba los reportes del taller dentro de la OT ni tiene la pestaña Taller y fotos: la ficha de taller de la OT de una cotización se llena desde Códigos internos (vista «Ficha de taller») y sus etapas se ven por código. El avance que muestran la OT, su lista y su expediente es el de su código interno cuando la OT nació de una cotización (`avance_de_ordenes`); en esa OT ya no tiene las pestañas Ficha y Etapas. La orden sin cotización (garantía, trabajo directo) conserva su avance y sus pestañas. El tipo de cambio lo registran Contabilidad o ella. Comprobado con los roles reales en el check 440. Desde la migración `20261126337000` (DKS, 2026-11-26) **pausa una OT en proceso, con su motivo, y la reanuda** (`ordenes.pausar`, en la cabecera de la OT): las jefaturas de taller que lo hacían ya no existen, y solo el administrador podía. No inicia, no termina, no devuelve a taller ni reabre la OT: eso sigue con `ordenes.cambiar_estado`. Desde la migración `20261212100000` (observaciones de Administración, entrega 3, 2026-12-11) lleva **su base de insumos de oficina y su padrón de proveedores, aparte de los de planta**: con `requerimientos.administracion` da de alta un insumo de oficina, que la base codifica `ADM-<tipo>-<categoría>-<NNN>` (`registrar_insumo_de_oficina`), y suma o saca de su base uno del catálogo de Almacén (`insumo_de_oficina`), en `/requerimientos/insumos-de-oficina`; Gerencia y quien tiene `compras.ver` la consultan sin los botones. Con `proveedores.oficina` (nuevo) registra y corrige los proveedores que son solo de Administración y suma a su base uno de Logística (`proveedor_de_oficina`); sus cuentas bancarias las sigue registrando quien tiene `proveedores.editar` (`guardar_cuentas_proveedor`). La guía de remisión de una OC la ve también quien tiene `compras.ver`, solo de las OC que esa persona ve. El RQ de planta, la OC de Logística y el alta de material no ofrecen lo que nació en la base de oficina (categorías `ADM_…`). |
| Tesorería | `tesoreria.gastos_del_mes` (desde la `20261212130000`: registra y anula cada gasto del mes con el día del pago y su comprobante, en `/costos/gastos-generales`), `tesoreria.ver_documentos`, `tesoreria.registrar_cobros`, `tesoreria.registrar_pagos` (con `tesoreria.caja`, desde la `20261230601000` paga además las órdenes de tributos que Gerencia aprobó; ver «La orden de pago de tributos»), `tesoreria.pagar_servicios`, `cotizaciones.ver_aprobadas`, `tesoreria.liberar`, `adquisiciones.ver`, `proveedores.ver_cuentas`, `ordenes.listar`, `ordenes.ver`, `planilla_diaria.pagar`, `subcontratos.pagar`, `tesoreria.caja` | Desde la migración `20261015120000` trabaja en cuatro secciones, en este orden: **Adquisiciones** (`/adquisiciones`), desde la migración `20261020170000` una fila por OC y por OS con su RQ, su aprobación, sus documentos (la cotización, la factura, la guía de remisión, cada voucher) y si se pagó, con el salto a pagar el saldo; la pestaña «Facturas» sigue con cada factura y sus OC; **Cuentas por cobrar** (`/tesoreria/por-cobrar`), desde la migración `20261015124000` las facturas de venta que registró Contabilidad, cada una con su código interno y su cotización, de la que vence antes a la que vence después: registra cada cobro **con su voucher** (`registrar_cobro_factura`, bucket privado `cobros-venta`) hasta cancelarla, al llegar al total o marcándolo cuando la detracción o la retención dejan menos, y anula con motivo un cobro mal registrado (`anular_cobro_factura`; el cobro a cuenta no se anula mientras siga vigente el que dejó cobrada la factura contando con él: primero ese, migración `20270104100000`); debajo ve las cotizaciones aprobadas con lo facturado y lo cobrado; **Cuentas por pagar** (`/tesoreria/por-pagar`), desde la migración `20261015122000` toda factura de compra que registró Contabilidad, al contado o a crédito, con sus OC, el aviso de si calza con ellas y su saldo: la paga **por factura con su voucher** (`registrar_pago_factura`, bucket privado `pagos-facturas`) y anula con motivo un pago mal registrado (`anular_pago_factura`); el `insert` directo en `pagos_adquisicion` está cerrado y un pago no se borra; y **Pagos de servicio** (`/tesoreria/pagos-de-servicio`), las órdenes de servicio que aprobó Gerencia, primero las conformes: paga cada una con su voucher (`registrar_pago_servicio`, bucket privado `pagos-servicio`) y anula con motivo un pago mal registrado; el pago a cuenta no se anula mientras siga vigente el que dio por cancelada la OS contando con él: primero ese (migración `20261022165000`). Desde la `20270104100000` lo pagado al proveedor no pasa de lo que le toca (con 1.00 de margen por el redondeo), ni se le paga una OS en dólares con detracción sin su tipo de cambio. Cada OS dice su código interno y su detracción (migración `20261015141000`): cuánto va a la cuenta del proveedor en el Banco de la Nación; al proveedor se le paga el resto. Ya no recibe la cotización liberada por Administración: abre en lectura toda cotización aprobada (`cotizaciones.ver_aprobadas`). Desde la migración `20261020174600` (2026-10-20) **ya no registra el tipo de cambio**: lo registra Contabilidad, y Tesorería lo lee como todos (la caja pasa sus dólares a soles con ese cambio); `/tesoreria/tipo-de-cambio` le dice «Sin permiso». Desde la migración `20261014202000` **paga la planilla diaria** que le manda RR. HH. (`/planilla-diaria`; las reglas con que se calcula las ve ahí, sin cambiarlas): ve la cuenta de cada persona de esa planilla y de nadie más (`planilla_diaria_cuentas`; la ficha y `trabajador_cuentas` le siguen cerradas), registra cada pago con su comprobante, de una persona o de varias en lote (`registrar_pago_planilla_diaria`), adjunta la boleta de pago de cada una (`subir_boleta_planilla_diaria`) y anula con motivo un pago mal registrado. Los archivos van al bucket privado `planilla-diaria`, solo a una planilla vigente. Su menú, en «El menú de cada puesto». Desde la migración `20261015221000` **paga los recibos por honorarios** de los subcontratos (`/tesoreria/recibos-por-honorarios`): ve la cuenta del subcontratista, paga el neto y adjunta el voucher (ver «Subcontratos y recibos por honorarios»). Desde la `20261214200000`, en la misma pantalla, «Personal de la casa»: paga con `tesoreria.registrar_pagos` y `tesoreria.caja` el recibo por honorarios del personal que Gerencia aprobó (`tesoreria_pagar_rxh_personal`, con su voucher y el egreso en la caja diaria, origen `PAGO_RXH_PERSONAL`) y anula con motivo un pago mal registrado; ve solo los aprobados y la cuenta de esa persona mientras su recibo está por pagar (`rxh_personal_cuentas_por_pagar`). Desde la migración `20261017200000` lleva la **caja diaria** (`/tesoreria/caja-diaria`, `tesoreria.caja`, solo Tesorería), como su libro ESTADO DE CAJA DIARIA: da de alta cada cuenta —un banco en una moneda, o la caja chica en efectivo— con su saldo inicial (`guardar_caja`); registra cada ingreso y egreso del día con su código interno si es de una unidad (`registrar_movimiento_caja`) y las transferencias entre cuentas, también de soles a dólares (`registrar_transferencia_caja`); y cierra cada día de cada cuenta contra el estado de cuenta, con observaciones si no cuadra (`cerrar_dia_caja`). Un día cerrado ya no cambia; los días se cierran en orden. Nada se borra: un movimiento se anula con motivo (`anular_movimiento_caja`) y el último cierre se reabre con motivo (`reabrir_dia_caja`). Desde la migración `20261017210000` una cuenta con saldo no se desactiva: primero se pasa su saldo con una transferencia, para que no se salga del consolidado. Cada movimiento guarda su origen (`movimientos_caja.origen`). Desde la migración `20261019100000` los pagos y cobros del sistema **mueven la caja solos**: cada pago de una factura de compra, de una orden de servicio, de un recibo por honorarios y de la planilla diaria, y cada cobro de una factura de venta, pide la cuenta activa de la que salió o a la que entró (`registrar_pago_factura`, `registrar_pago_servicio`, `registrar_pago_recibo_honorarios`, `registrar_pago_planilla_diaria` y `registrar_cobro_factura` reciben `p_caja`; quien paga tiene que tener además `tesoreria.caja`) y la base deja su egreso o su ingreso ese día, con el código interno de la OS si lo tiene. Si la cuenta es de otra moneda, pide lo que salió o entró en ella y guarda el tipo de cambio. Un pago de antes de que la cuenta empiece no la mueve (ya está en su saldo inicial) y un día cerrado no recibe pagos ni anulaciones. Ese movimiento no se anula suelto: se anula anulando su pago o su cobro, que anula los dos con el mismo motivo. Desde la migración `20270104200000`, si ese ingreso o egreso ya estaba escrito a mano en la caja, al registrar el pago o el cobro Tesorería dice **«Es este que ya anoté»**: el documento toma ese movimiento, o una parte si es de varios (`caja_movimientos_reconocidos`), la caja no suma otro y un día cerrado queda como está. El movimiento tomado no se anula suelto; al anular el pago o el cobro queda libre y sigue en la caja. Esa tabla la leen `tesoreria.caja` y `tesoreria.ver_caja`, y solo la escribe la base. Desde la `20270104300000` también mueven la caja solos cada **gasto del mes** (`registrar_gasto_del_mes`; la depreciación no, porque no es un pago) y cada **pago o cobro de un activo** (`activos_registrar_pago`): las dos funciones piden la cuenta y, además de su permiso, `tesoreria.caja`. Las tablas `cajas`, `movimientos_caja` y `cierres_caja` solo se escriben por esas funciones; Gerencia las lee con `tesoreria.ver_caja` (migración `20261126310000`) y Contabilidad no las ve. Desde las migraciones `20261126101000` y `20261126540000` (plan 11.3) consulta la **historia de los días cerrados** (`/tesoreria/caja-diaria/cierres`, botón «Días cerrados» de la caja diaria, `historia_cierres_caja`): cada cierre con quién lo cerró, la hora, el saldo del sistema, el del estado de cuenta y la diferencia, con un filtro «No cuadran», y los reabiertos con su motivo. Solo se lee. La ven `tesoreria.caja` y `tesoreria.ver_caja` (Gerencia); Costos no, aunque tiene `tesoreria.ver_documentos` (StudioGRCI, 2026-11-26). Desde la migración `20261126550000` cada cierre de una cuenta de banco guarda **su captura del estado de cuenta** de ese día (`cierres_caja.captura_ruta`, bucket privado `cierre-caja`, imagen o PDF de hasta 10 MB; en la caja chica, la foto del conteo si se quiere): `cerrar_dia_caja` no cierra un banco sin ella, y la historia la abre en cada cierre. La sube quien tiene `tesoreria.caja`; la ven `tesoreria.caja` y `tesoreria.ver_caja` (StudioGRCI, 2026-11-26). Los cierres de antes dicen que se cerraron antes de que se pidiera. Desde la migración `20261017300000` el egreso manual con código interno entra al costo de ese código (el de una cuenta en dólares con tipo de cambio propio, en soles a ese cambio); el que deja un pago del sistema no, porque ya está en su costo. Tesorería no lee el costo de los códigos. Desde la migración `20261020174500` cada cuenta guarda la **captura del saldo** con que se abrió, la que se ve en la aplicación del banco (`cajas.apertura_ruta`, bucket privado `apertura-caja`, imagen o PDF de hasta 10 MB): una cuenta de banco nueva no se da de alta sin ella, ni pasa a banco sin ella la que era de efectivo (`guardar_caja` la exige) y la caja chica la lleva si se quiere. Se ve después desde la cuenta («Ver la captura del saldo»). Una cuenta de antes la adjunta con «Corregir», tenga o no movimientos; ya adjuntada, se cambia solo mientras la cuenta no tenga movimientos ni cierres, porque es la evidencia del saldo inicial. La subida y la lectura las deciden `tesoreria.caja` y la política del bucket (quien la subió o la cuenta que la nombra); una que ninguna cuenta nombra solo la quita quien la subió. Desde la migración `20261020210000` paga también la **OC con boleta**, nota de venta o recibo, directo y contra la OC, como paga la OS: en Cuentas por pagar, «OC con boleta por pagar», con su voucher (bucket privado `pagos-compras`) y desde una cuenta de la caja (`registrar_pago_compra` pide `tesoreria.registrar_pagos` y `tesoreria.caja`; `anular_pago_compra`, lo mismo y el motivo). Al pagar una factura, una OC con boleta o una OS tiene a la vista el PDF de la OC (`compras.ver`), la factura, la boleta o los documentos de la OS, y las cuentas del proveedor (`proveedores.ver_cuentas`), con la de la moneda del documento primero. La OC con boleta que Gerencia ya había aprobado antes de esa migración (`pago_en_tesoreria = false`) se dio por pagada fuera del sistema y no aparece como deuda; si no se pagó, Tesorería la pasa a Cuentas por pagar desde Adquisiciones con «No se pagó» (`pasar_compra_a_tesoreria`, `tesoreria.registrar_pagos`; no vuelve atrás y queda en la auditoría). Una OC se paga por un solo camino, y la base lo rechaza en los dos sentidos: la que tiene comprobante registrado, o cuyo comprobante ya entregó el proveedor (Contabilidad lo tiene en borrador o Logística anexó la factura a la OC y nadie la registró, ni para otra OC del mismo proveedor), no se paga directo (`comprobante_en_camino`); y si la factura llega a una OC que Tesorería ya pagó directo, al registrarla toma lo pagado por la boleta y solo se paga por ella lo que falte. Si es por menos, lo que no tomó queda pagado de más: a quien tiene `tesoreria.registrar_pagos` le llega el aviso y la tarjeta sale arriba en Cuentas por pagar. Desde la undécima vuelta de esa migración ningún pago bien hecho se anula para cuadrar: lo que el proveedor devuelve se registra como **devolución** con su constancia (tabla `devoluciones_orden_compra`, que leen los que leen `pagos_orden_compra`; `registrar_devolucion_compra` pide `tesoreria.registrar_pagos` y `tesoreria.caja`, y deja su ingreso en la caja diaria; `anular_devolucion_compra`, `tesoreria.registrar_pagos` y el motivo, y anula ese ingreso o, con su día cerrado, lo extorna hoy). Si el proveedor lo descuenta de otra factura suya, o la factura va en otra moneda y lo toma a su cambio, Tesorería se lo pasa a mano (`tomar_pago_de_la_boleta`, `tesoreria.registrar_pagos`, sin mover la caja) y lo deshace con motivo (`soltar_pago_de_la_boleta`); las facturas donde descontar las lista `facturas_para_descontar` (`tesoreria.registrar_pagos`). La factura en otra moneda no toma sola lo pagado por la boleta y no se paga encima hasta que se le pase. Contabilidad, al registrar la factura, lee lo que tomó con `pago_directo_de_la_factura` (`adquisiciones.ver` o `adquisiciones.registrar`). Un pago con una devolución vigente no se anula: primero la devolución. Con un pago directo vigente, el total de la OC no sube; sin factura, puede bajar hasta lo neto pagado (los pagos menos lo devuelto), nunca a cero. Al registrar una devolución de una OC sin factura que deja algo pagado sin llegar al total, Tesorería dice si con eso la OC queda pagada, porque el proveedor cobró de más o entregó menos, o si debe lo que falta (`p_deja_pagada`). Quién la cancela lo decide la base (`pago_que_cancela_la_compra`): manda lo último que dijo Tesorería, el pago marcado «Sí, queda pagada» o la devolución; desde la `20270122100000`, el «Sí, queda pagada» deja de valer si después se anula un pago registrado antes que él (la OC vuelve a deber lo que falta y Tesorería lo dice otra vez), y el pago con «Sí» se rechaza si lo que falta cambió desde que se abrió la ventana. El descuento en otra factura lleva la nota de crédito o el documento del descuento (DKS, 2026-10-21). En Pagos de servicio adjunta la factura de la OS si el proveedor se la manda a ella (`tesoreria.pagar_servicios`). Desde la migración `20261022175000` la factura de una OC con boleta que se dio por pagada fuera no se paga hasta que Contabilidad diga si ya se pagó (`pagos_adquisicion` lo rechaza y no suma al «Por pagar»); el pago que Contabilidad anotó como hecho fuera lo anula Tesorería con su motivo si resultó que no salió (`anular_pago_compra`). Desde la migración `20261022200000` paga también la **boleta de una parte** de la OC que llega en partes, unas con boleta y otras con factura: en Cuentas por pagar, «Boletas de una parte», hasta el monto de la boleta, con su voucher en `pagos-compras` y desde una cuenta de la caja (`registrar_pago_parte_con_boleta` pide `tesoreria.registrar_pagos` y `tesoreria.caja`; `anular_pago_parte_con_boleta`, `tesoreria.registrar_pagos` y el motivo; la lista, `partes_con_boleta_por_pagar`, `tesoreria.registrar_pagos` o `tesoreria.ver_documentos`). Esos pagos van en su tabla, `pagos_parte_con_boleta`, que solo se escribe por esas funciones, y la factura del resto no los toma: lo demás de la OC se paga por ella. Con una boleta de una parte, la OC con boleta ya no se paga entera directo. |
| Contabilidad | `tributos.emitir` (desde la `20261230601000`: emite la orden de pago de cada tributo con su declaración, vuelve a emitir la que Gerencia rechazó y anula la que no se pagó; desde la `20270116100000` cierra sola la que compensó con retenciones, con su comprobante; ver «La orden de pago de tributos»), `clientes.ver` (desde la `20261211100000`, decisión del 2026-12-11: lee los clientes, sus contactos y sus unidades, en consulta, para saber de quién es la venta que ve en la OT y en el reporte de órdenes; `/clientes` y `/unidades` se le abren por su dirección, fuera de su menú, con los contactos y las OT de cada cliente; no registra ni corrige nada), `compras.directa_area` (desde la `20261204420000`: la OC directa de su área), `resultados.ver` (desde la `20261128130000`: los resultados de Metal Work, con el costo de cada código), `contabilidad.facturar`, `cotizaciones.ver_aprobadas`, `tesoreria.tipo_cambio`, `compras.guia_remision`, `compras.detraccion`, `subcontratos.ver`, `adquisiciones.ver`, `adquisiciones.registrar`, `proveedores.editar`, `proveedores.ver_cuentas`, `almacen.ver`, `contabilidad.cargar_rxh` (desde la `20261227700000`, StudioGRCI, 2026-12-18) | Desde la migración `20261227700000` **carga el recibo por honorarios que RR. HH. no cargó**: el del personal de la casa en `/rrhh/recibos-por-honorarios` (nace por aprobar, Gerencia lo aprueba y RR. HH. recibe el aviso) y el de un subcontrato de mano de obra en `/subcontratos/<id>`. La base rechaza el mismo recibo o un periodo ya cubierto. Contesta lo observado y anula **solo los que cargó ella** (`exigir_mano_sobre_rxh_personal`, `exigir_anulacion_de_recibo_honorarios`); si anula uno, RR. HH. recibe el aviso de que vuelve a faltar. No da de alta fichas, subcontratos ni subcontratistas, no toca los subcontratos de Administración y no lee la ficha del personal: el nombre y el cargo de quien emite le llegan por `rxh_personal_quienes_emiten`. En su menú: «Recibos del personal», «Subcontratos» y el tipo de cambio en su grupo; «Consultas» nace plegado. Desde la migración `20261015124000` **factura por código interno** en `/contabilidad/facturacion`: ve cada cotización que Gerencia aprobó, con el cliente (RUC y dirección fiscal), el total con IGV y el archivo aprobado; cuando Administración carga la OT con el código interno de la unidad, registra la factura que emitió en SUNAT con su número, fechas, moneda, total y PDF (`registrar_factura_venta_de_unidad`, bucket privado `facturas-venta`). Una cotización puede llevar varias (la inicial y el saldo); si lo facturado pasa del total de la cotización, la pantalla avisa sin impedirlo. Desde la migración `20261126998000`, en la cotización de varias unidades la factura dice **de qué unidad es**, o que es por toda la cotización (se reparte en partes iguales, `facturas_venta_unidades`): cada unidad se factura cuando tiene su OT, y la de toda la cotización cuando están todas; el aviso compara contra lo que le toca a la unidad. La factura entra sola a las cuentas por cobrar de Tesorería, que recibe el aviso. No se borra: se anula con motivo mientras no tenga cobros vigentes (`anular_factura_venta`) y su número queda libre. En **Adquisiciones** registra cada factura de compra con una o varias OC del mismo proveedor y la misma condición de pago (`adquisiciones_ordenes_compra`, migración `20261015122000`): ahí ve las OC que esperan su factura (`compras_sin_factura`) y si el total de cada factura calza con el de sus OC, con IGV si la OC va con factura (`adquisiciones_control`). Es solo un aviso: una factura que no calza se registra igual. Registrada, sus OC ya no cambian, y Logística ya no cambia la condición de pago ni la moneda de esas OC. Ve el kardex del almacén, las guías y las salidas, sin registrar nada (`almacen.ver`, migración `20261015120000`). Registra y corrige el tipo de cambio del día (migración `20261001150000`); desde la `20261020174600` es la única, con Administración, que lo registra: Tesorería ya no. Desde esa misma migración **no lee los requerimientos** (perdió `requerimientos.ver`, que tenía desde la `20260929190000`): `/requerimientos` y la atención le dicen «Sin permiso»; el número de RQ lo sigue viendo en la lista de Adquisiciones (`insumos_de_compras`), pero el kardex y el formato de salida del almacén ya no se lo muestran (lo leen de `requerimientos`). Si al cerrar el costeo de un código falta el tipo de cambio, el mensaje remite a Contabilidad (`cerrar_costeo_codigo`). Las OC de antes, las que salieron de la solicitud de materiales de una OT, las sigue viendo enteras con sus líneas y su PDF: esa solicitud y sus líneas las lee también quien tiene `adquisiciones.ver` (`ver_requerimientos_materiales`, `ver_requerimiento_material_detalles`), con el alcance por área de siempre, y registra su factura como la de cualquier otra. El puesto se llama «Contabilidad» (era «Contabilidad y Adquisiciones»). Desde la migración `20261020171000` la Gestión de compras ya no es suya (ni en el menú, ni por la dirección, ni por la API): carga la guía de remisión en PDF **desde Adquisiciones**, en la fila de cada OC que Logística puso en la lista del conductor, con el peso que puso Logística (filtro «Guía por cargar», `guias_por_emitir`), y la anula con motivo si salió mal. No programa ni cambia el peso. En Adquisiciones ve también, de cada OC y OS, el RQ de donde sale, la cotización y los PDF que adjuntó Logística y los pagos de Tesorería con su voucher (`trazabilidad_de_compras`, migración `20261020170000`). En Órdenes de servicio (`/compras/servicios`) corrige si cada OS lleva detracción y de qué tipo según SUNAT, aunque ya tenga conformidad; no emite ni cambia el código interno (migración `20261015141000`). Consulta los recibos por honorarios con su retención de cuarta categoría y sus pagos (`subcontratos.ver`, migración `20261015221000`), para declararla en el PLAME. Desde la migración `20261022170000` (decisión de DKS del 22/10) anota el **RUC de quien emitió** cada factura de compra (`adquisiciones.ruc_proveedor`): la OC del padrón lo pone sola, el detector lo lee del XML o del PDF, y sin él la factura de compra no se registra; con él la factura se liga solo a las OC de ese RUC, y la misma factura escrita con otro nombre se reconoce por el RUC. Las registradas antes se quedan sin RUC. Desde la `20261022175000`, la factura de una OC con boleta que se dio por pagada fuera **espera a Contabilidad**: dice si esa OC ya se pagó (cuándo, cuánto y cómo lo sabe; queda un pago de la OC hecho fuera, sin voucher ni caja, que la factura toma) o si falta pagarla (`confirmar_pago_de_la_boleta`, `adquisiciones.registrar`). No vuelve atrás. Desde la `20261026120000` (DKS, 26/10) cada OC que empieza a esperar deja un aviso «Pago por confirmar» a cada cuenta activa con `adquisiciones.registrar`, también a la que registró la factura (`avisar_pago_por_confirmar`); uno por OC mientras no se lea, y se da por leído cuando la OC deja de esperar. |
| Diseño e ingeniería | `diseno.planos`, `diseno.materiales` (desde la `20261202100000`; también el Líder de Diseño), `diseno.merma`, `diseno.evaluar`, `diseno.carrocerias`, `diseno.unidades`, `diseno.codigos`, `ordenes.listar`, `ordenes.ver`, `requerimientos.ver`, `requerimientos.ver_metrado` (desde la `20261203400000`, solo consulta; también el Líder de Diseño. Hasta entonces tenían `requerimientos.autorizar_metrado`) | Prepara la ficha técnica, guía de planos y desglose de materiales. Evalúa y fija el % de merma de material de cada OT abierta (pestaña Materiales). No consulta importes ni PDF comerciales. Hace la evaluación de desempeño de su personal (`/diseno/evaluaciones`, migración `20261001190000`): la ve solo él mientras es borrador, la envía (a Administración hasta el 2026-12-12; desde entonces a Recursos Humanos) y, enviada, ya no la corrige salvo que se la devuelvan. El Líder de Diseño tiene el mismo permiso y ve solo las suyas. Desde la migración `20261202100000` quien evalúa **escribe su nombre** como evaluador (es el que sale en la ficha y en el PDF; la cuenta del puesto se llama «DISEÑO METAL WORK» y no es una persona): sin escribirlo la base conserva el de la cuenta, y se corrige mientras es borrador o está devuelta. Ve y corrige Carrocerías (`diseno.carrocerias`: nombre, descripción, medidas técnicas y si está activa) y Unidades (`diseno.unidades`: los datos del vehículo y si está activa; el cliente de la unidad lo sigue cambiando Ventas, y desde la migración `20261127200000` la base lo exige también por la API: con `diseno.unidades` el cambio de cliente se rechaza), migración `20261001213000`. Ve las fichas técnicas de cada carrocería: las escondía `cotizaciones.ver`, que no tenía ningún puesto, y con la cuenta real se veían 0 de 38. Aprueba u observa el informe semanal del colaborador y ahí termina. Comprobado con el rol real en producción el 2026-10-01. Ve la ficha de taller de la OT pero no la llena: desde el 2026-10-02 la llena Administración (migración `20261001222000`). Agrega material a la OT aunque todavía no haya planos y corrige la línea entera mientras nadie la haya pedido al almacén (migración `20261001221000`); guarda las etapas por partes hasta llegar al 100 % (migración `20261001220000`). Desde la migración `20261022113000` (decisión de StudioGRCI del 2026-10-21) guarda en la orden el Excel del cronograma que carga (fila `CRONOGRAMA` en `ot_adjuntos` y su `.xlsx` en Storage, con `diseno.planos`) y lo quita si se equivocó; el PDF de la orden no lo sube. Desde la migración `20261215100000` (pedido 31 de Administración; decisión de StudioGRCI del 2026-12-12, «Jefes evalúan; recibe RR. HH.») la evaluación de desempeño la hace **cada jefe para la gente a su cargo** con `evaluaciones.evaluar`: Gerencia General, Gerencia de Producción, Supervisión General, la Supervisión de cada área, Logística y Administración (la de su oficina); Diseño sigue con `diseno.evaluar`. Las dos valen lo mismo (`puede_evaluar_desempeno()` en las cuatro políticas y en el disparador): cada uno ve solo las suyas y las envía. Las **recibe o devuelve Recursos Humanos** (`evaluaciones.recibir`, en vez de Administración, que pierde `administracion.recibir_evaluacion`), y **Administración las consulta** y baja los reportes (`evaluaciones.consultar`), sin recibirlas ni devolverlas. Quien la hizo no la recibe. Al enviarla le llega el aviso a RR. HH.; al devolverla, a quien la hizo. Eligen a la persona de la lista del personal activo, primero la de su área (`personal_para_evaluar()`, sin DNI ni nada de RR. HH.), y la evaluación queda enlazada a su ficha (`trabajador_id`) y sale en su perfil para quien la puede leer. Gerencia General ve solo las suyas (checks 319 y 567). |
| Colaborador de Diseño | `diseno.preparar_informe`, `diseno.subir_pdf`, `ordenes.listar`, `ordenes.ver`, `requerimientos.emitir`, `requerimientos.ver`, `diseno.ver_materiales` (desde la `20261202100000`). Tuvo `almacen.stock` (desde la `20261106100000`) y `diseno.materiales` (desde la `20261202100000`) hasta la `20261207500000` | Llena el informe semanal en el formato MW-IF-DI-01 (`/diseno/informe-semanal`, migración `20261001201500`): sus actividades diarias (modelado 3D, ploteo, plano de corte DXF, ensamble 3D, modificaciones…), cada una con el día en que la hizo —hoy o uno anterior, sin planificar— y según lo que pidió el día y su urgencia, solo a nombre de los colaboradores del equipo de cada OT. Ve el código interno y si es CM o SR de esas OT (`identificacion_ot_diseno`) sin leer `unidades`. Corrige y quita lo suyo mientras el informe de la semana no se envía; enviado, la semana queda cerrada hasta que Diseño lo devuelve. Diseño lo aprueba y ahí termina: desde la migración `20261001213000` no pasa a Administración, y al aprobarse el aviso le llega al colaborador. La serie sigue la de papel: el primero del sistema es el N.º 022 (semana del 28/09/2026) y las semanas hasta el 21/09/2026 no se abren. Comprobado con el rol real en producción el 2026-10-01. Desde la migración `20261106100000` (observaciones de Diseño, 2026-11-06): revisa la OT, pide material solo por requerimiento (`requerimientos.emitir`, mirando antes el stock con `almacen.stock`); a diferencia del puesto Requerimientos, corrige y anula solo los RQ que registró él (trigger `trg_el_colaborador_solo_toca_sus_rq` en `requerimientos` y `requerimiento_lineas`, y la tarjeta no le muestra los botones en los ajenos). La pantalla ya no le ofrece registrar el avance de planos (la base todavía lo aceptaría por la API: `diseno_entregas_crear` sigue igual) ni sube el PDF de un plano en la OT: `ot_plano_versiones` y su bucket exigen `diseno.planos` (trigger `trg_solo_el_encargado_sube_planos` y política `planos_subir`). Los planos los sube el encargado tras sus 2 o 3 revisiones. Desde la migración `20261202100000` (observaciones de Diseño, 2026-12-02: «le corresponde al colaborador de Diseño, dado que ellos realizan el diseño») **carga y corrige la lista de materiales de cada código** en «Gestión de materiales» (`diseno.materiales`: `guardar_material_codigo` y `quitar_material_codigo` aceptan `diseno.codigos` o ese permiso), con lo comprado y lo salido del almacén y lo que pidieron las áreas; en esa pantalla ve solo Materiales: no la OT, ni lo que Diseño entrega, ni los planos, DXF o etapas de la pantalla (siguen con `diseno.codigos`), y no adjunta la ficha técnica. En la base lee, además de la lista, las etapas del código, quién lleva cada una, y los datos de los planos que dan las funciones `codigo_interno_planos` y `codigo_plano_historial` (número, nombre, área, nombre del archivo y quién lo subió y lo recibió; es lo que ya leen Almacén y los supervisores): no lee la tabla de planos ni sus revisiones directamente, ni el PDF del plano, ni los DXF, ni «Lo que Diseño entrega» (la base lo rechaza). Consulta el catálogo «Materiales» (`diseno.ver_materiales`, como Gerencia: nombre, unidad y especificación; sin dar de alta, que sigue siendo de `diseno.planos`). El catálogo no muestra existencias ni llegadas: lo que se compró y lo que salió del almacén por código está en «Gestión de materiales», y el stock en «Stock en almacén». Comprobado con el rol real: check `540`. **Desde la migración `20261207500000`** (observaciones de los colaboradores de Diseño, 2026-12-07, decisión de StudioGRCI: «solo debe tener Informe semanal de Diseño, Órdenes de trabajo, Requerimientos y Materiales»): ya no carga la lista de materiales (la carga el jefe de Diseño con `diseno.codigos`) ni mira el stock; su menú es Dashboard, Informe semanal, Órdenes de trabajo, Requerimientos y el catálogo Materiales en consulta (más «Reportar», de todos). En la OT ve solo la tarjeta «Orden de trabajo»: el PDF de la orden y las observaciones, que anota (ni el cronograma ni la ficha técnica); sin pestañas, avance, etapas, cliente y unidad ni datos del trabajo (`soloVeLaOrdenEnPapel`; un enlace viejo a otra pestaña, al expediente o a Planos abre la orden en papel). La lista de OT va por ingreso, la última cargada primero (`ot_resumen.creado_en`), con la fecha de ingreso, y en ella lee la razón social del cliente y el nombre de la unidad de cada OT por `datos_de_ordenes_para_diseno`, sin `clientes.ver`: no lee RUC, teléfono ni las tablas de clientes y unidades. Busca su OT por cliente, placa o código con `ordenes_que_busca_diseno` (las 100 últimas que ingresaron, sin las anuladas). Comprobado con el rol real: checks `540` y `552`, y `herramientas/banco/probar-colaborador-ve-solo-su-trabajo.mjs`. **Desde la migración `20261207510000`** (láminas 3 y 4 de las mismas observaciones): pide el material por OT. Requerimientos le abre la lista de OT por ingreso y, en cada una, «Añadir requerimiento» con el código de la OT y lo pedido para ese código (N.º, ítem y código, grupo, unidad, especificación y cantidad), lo más nuevo primero y sin el trayecto del material. **Ya no corrige ni anula ningún RQ, tampoco los suyos**: `fn_el_colaborador_solo_toca_sus_rq` lo deja escribir un RQ y sus insumos solo en la transacción que lo emite; si algo cambió, pide otro y Requerimientos lo revisa al validarlo. Sigue sustentando lo que se pasa del metrado (`requerimiento_sustentos`): lo suyo que espera el sustento sale arriba de la lista de OT y de cada OT, con «Escribir el sustento», y el «No autorizado» de Requerimientos le dice que sustente otra vez o pida otro RQ (`autorizar_insumos`). No ve las tarjetas de RQ, su trayecto ni la atención: `?rq=`, `?ver=sustentar`, `?codigo=` y `/requerimientos/atencion` lo dejan en su lista de OT. Comprobado con el rol real: checks `451` y `553`, y `herramientas/banco/probar-colaborador-pide-por-ot.mjs`. **Desde la migración `20261209100000`** (lámina 4: «toda esta data le corresponde al área de Requerimientos llenar»): en «Añadir requerimiento» elige solo cada insumo del catálogo de Almacén y su cantidad; la OT y su código van puestos. Su RQ nace como pedido con el área **Diseño** y la justificación «Material para la OT …», sin fecha: `emitir_requerimiento` le acepta a él, y a nadie más, el de operación con Diseño, que es un área del de Administración. Requerimientos (`requerimientos.validar`) pone el área de planta que lo necesita, escribe para qué es y, si la sabe, la fecha al validarlo, en un solo paso (`completar_y_validar_pedido`); `validar_requerimiento` a secas no valida el pedido sin su área. Cada insumo sale del catálogo: la base le rechaza un material nuevo (`trg_rq_linea_el_colaborador_pide_del_catalogo`). fuera de esa función el área de un requerimiento sigue sin cambiar (`fn_rq_guardia`). Comprobado con el rol real: check `554` y `herramientas/banco/probar-colaborador-pide-solo-insumos.mjs`. |
| Supervisión de Producción, Maestranza y Acabados | `produccion.actividades`, `produccion.reportar_tarea`, `produccion.registrar`, `produccion.ver`, `reporte_diario.registrar`, `codigos_internos.area`, `subcontratos.area`, `almacen.stock`, `requerimientos.area`, `requerimientos.crear`, `requerimientos.ver`, `costos.registrar_gasto`, `ssoma.reportar_por_otro` (sacados de producción el 2026-11-26), `evaluaciones.evaluar` (desde la `20261215100000`: evalúa el desempeño de la gente a su cargo y lo envía a RR. HH.; ve solo las suyas) | Desde la migración `20261120300000` registra el RQ de operación de su propia área, por unidad, en «RQ por unidad» (`/requerimientos/unidades`), y corrige o anula solo los que registró él. Desde la migración `20261016120000` no tenía ningún permiso de la OT; desde la `20261202100000` (2026-12-02, pedido del puesto de Producción) **la consulta** —`ordenes.listar` y `ordenes.ver`, en «Consultas»: el resumen, el expediente y los planos de la OT, y desde la `20261222100000` su «Cotización aprobada» sin lo comercial—, sin crearla ni editarla, sin tareas con foto ni vistos buenos, sin importes (los piden `costos.ver` o `cotizaciones.ver_pdf_comercial`, que no tiene) y sin abrirla en el taller ni cambiarle el estado; reporta por código en su reporte diario. La OT se da por puesto, no por área: la consultan los tres supervisores (Maestranza, Producción y Acabados). Desde esa misma migración los **DXF de corte** los ve solo el supervisor de Maestranza (`puede_ver_dxf` mira su propia área): Producción ya no los ve ni recibe el aviso «DXF nuevos». Desde la migración `20261014180000` sube su **reporte diario** (`/reportes-diarios`): uno por código interno, con asunto, breve descripción, cada trabajo con su porcentaje de avance, el personal de la lista de RR. HH. con sus horas (por trabajo o «Personal general» para todo el reporte) y hasta tres fotos, que se achican en el teléfono (`registrar_reporte_diario`). Las horas entran solas al tareo de RR. HH.; un día de una persona no pasa de 16 horas. Ve solo sus propios reportes y el nombre y cargo de las personas activas (`reporte_diario_personal_disponible`), nunca su costo ni su cuenta. El reporte no se corrige: lo anula con motivo dentro de 7 días (`anular_reporte_diario`) y sus horas salen del costeo. Desde la migración `20261014201000` el reporte lo validan Gerencia y RR. HH.; ya validado por las dos, el supervisor no lo anula (lo hace RR. HH.). Si una de las dos lo **observa**, le llega el aviso y lo **corrige y sube de nuevo** desde el observado, con lo escrito y sus fotos (`registrar_reporte_corregido`): el observado queda anulado con la observación como motivo. El jefe de Producción tiene el mismo permiso. Desde la migración `20261016950000` ve el **stock en almacén** (`/almacen/stock`, `almacen.stock`, también el jefe de Producción): cuánto hay de cada material en los cuatro almacenes, tal como lo reporta Almacén en su kardex, y de qué código interno es cada accesorio; sin precios, sin movimientos y sin abrir el kardex (`stock_en_almacen`, que exige `almacen.stock` o `almacen.ver`). En Requerimientos ve primero los de su área y, con «Todas las áreas», los demás. Desde el 2026-10-20 cada RQ es una tarjeta con sus cuatro pasos y, mientras va en camino, sus insumos a la vista: cada uno con su barra partida en lo que ya se entregó, lo que se puede recoger en Almacén (lo que Almacén tenía más lo que de verdad entró de su compra, aunque el proveedor trajera solo una parte), lo que falta que traiga Logística (con su OC y en qué va) y lo que Almacén todavía no revisa; arriba, cuántos insumos se pueden recoger, y al tocar esa cifra quedan solo esos RQ. Si ya llegó todo lo que faltaba, la tarjeta dice «Ya llegó todo» y el paso de ahora es «Para recoger», aunque Almacén todavía no lo marque listo (check 420 y `herramientas/banco/probar-codigo-y-tarjetas-rq.mjs`, corridos el 2026-10-20 en la base local y en el banco con la cuenta de cada puesto). Lo de antes, por insumo, se comprobó con las cuentas reales en producción el 2026-10-15 (check 395). Desde la migración `20261020181000` esa lista trae solo a la gente activa de **planilla de taller** de Maestranza, Producción o Acabados, y la base no acepta a nadie más en un reporte nuevo (`fn_reporte_diario_solo_gente_del_taller`); al corregir un observado, quien ya iba en él se conserva. La planilla la elige RR. HH. en la ficha (`rrhh_guardar_planilla_trabajador`, `rrhh.personal`). Desde la migración `20261126331000` (Plan 1, entrega 1.1) cada reporte, en la lista y en el detalle, lleva su **recorrido**: lo subió, el visto de RR. HH. y el de Gerencia, la observación y su corrección, con el puesto de quien dio cada paso (nunca su nombre), quién lo tiene ahora y hace cuántos días por fecha de Lima (`recorrido_de_reportes_diarios`, que devuelve solo los reportes que la política le deja ver: al supervisor, los suyos). Arriba de la lista van sus reportes observados por corregir, de cualquier mes, con el área que observó, hace cuántos días, el motivo y «Corregir y subir de nuevo» (check 473 y `herramientas/banco/probar-recorrido-del-reporte.mjs`). |
| Supervisión general | `costos.ver`, `evaluaciones.evaluar` (desde la `20261215100000`: evalúa el desempeño de la gente a su cargo y lo envía a RR. HH.; ve solo las suyas) | **Sin cuentas desde el 2026-10-19** (migración `20261017310000`): Gerencia dijo que ya no hay Supervisión general, solo la de Producción, Maestranza y Acabados. La cuenta que tenía este puesto pasó a administración, y el puesto ya no se ofrece al dar de alta personal. Lo que sigue es de antes de ese día; sus permisos completos están en la base (`roles_permisos`). Ve el costo de cada OT; no fija el presupuesto ni cierra el costo. Comprobado con el rol real en producción el 2026-10-01. El 2026-10-17 la base de producción ya no le daba `cotizaciones.ver_pdf_comercial`: no ve el precio de venta ni el margen. Desde la migración `20261017300000`, con `costos.ver` lee el costo completo de cada código interno (`codigos_internos_costo`), sin el precio, el margen, el presupuesto ni su semáforo, y el costo cerrado sin su margen; la tabla de cierres (`codigo_interno_cierres`) no la lee, porque guarda el margen, y esa tabla no se copia a la auditoría (`audit_log`). |
| Operario | `ordenes.listar`, `ordenes.ver`, `produccion.registrar` | Registra el avance operativo autorizado. No ve la cotización comercial. |
| Almacenero | `almacen.ver`, `almacen.recibir`, `almacen.despachar`, `almacen.ajustar`, `almacen.prestar` (desde la `20261212150000`: presta de un código a otro), `requerimientos.ver`, `equipos.ver`, `equipos.asignar` | Lleva el kardex (`/almacen/kardex`): registra ingresos, salidas y el conteo físico. Toda salida va vinculada a un vehículo registrado o al código de su unidad, con foto y nombre de quien recibe. Comprobado con el rol real el 2026-10-01 (check 314). Desde el 2026-10-15 `/almacen/stock` vuelve como la vista de Supervisión («Stock en almacén», sin precios); desde el 2026-10-20 Almacén la tiene en su menú junto al kardex, para compartir lo que hay, y al revisar el stock de un RQ ve junto a cada insumo cuánto está libre (ver «Stock en almacén: lo libre y lo de cada código»). No abre la OT (desde la migración `20261016120000` la base no le da `ordenes.ver`): lo que lleva cada unidad lo ve en «Materiales por código». Sin internet, anota en la planilla de Excel que baja del kardex (botón «Sin internet», en la esquina derecha) (`/almacen/kardex/planilla`, con `almacen.recibir` o `almacen.despachar`) y la carga al volver: cada fila entra con su fecha real, como máximo de 31 días atrás y no antes del último conteo o corrección del material (desde la migración `20261210300000`, «Llegó material» y «Se consumió» del inventario por familia no la traban) (`registrar_ingreso_planilla` exige `almacen.recibir`; `registrar_salida_planilla`, `almacen.despachar`; migración `20261001200000`). Cargar la misma planilla otra vez no duplica nada. Comprobado con el rol real en producción el 2026-10-01 (check 316). Revisa el material que Logística da de alta (migración `20261203110000`, DKS 2026-12-02): en el kardex, «Materiales por revisar» (`materiales_por_revisar`, con `almacen.recibir`; también cuenta en «Te toca») lista los que llegan con código `PROV-…`, y cada uno se confirma tal cual, se corrige (`almacen_revisar_material`: nombre, categoría, unidad, especificación y código) o se une al que ya existía con otro nombre (`almacen_unir_material`: las órdenes de compra pasan al del catálogo y el provisional queda dado de baja, no se borra). Solo toca los que Logística dejó por revisar (`revision_almacen_pendiente`), nunca el resto del catálogo (de Diseño, `diseno.planos`) ni los `PROV-…` de la carga del inventario. La unidad no cambia con movimientos, conteos o valorizaciones ni si ya la piden un requerimiento, una OT o un código interno; el nombre y el código sí. No duplica un nombre en la misma unidad ni repite un código (admite la Ñ). Si lo corregido está en una orden de compra viva, avisa a quien hizo cada orden y a quien dio de alta el material, con el número de la orden y la unidad de antes y de ahora (check 541). Desde la migración `20261210100000` (StudioGRCI, 2026-12-09: el inventario por familia, entrega 1) **clasifica cada material en una subfamilia** de su familia (`almacen_fijar_subfamilia`, con `almacen.recibir`, el mismo permiso de su kardex) y da de alta la subfamilia que falte (`almacen_crear_subfamilia`, el nombre en MAYÚSCULAS y sin repetirse en la familia); desde la entrega 2, en «Inventario por familia» (ver abajo). No escribe en `materiales` ni en `subfamilias_material` directo: la política de `materiales` sigue pidiendo `diseno.planos` y la tabla nueva solo se lee. Diseño, dueño del catálogo, no ve la subfamilia en su pantalla de Materiales: si cambia la familia de un material, la subfamilia se suelta sola; por la API (su política de `materiales`) podría fijarla, y el disparador `trg_subfamilia_de_su_familia` le exige lo mismo que a Almacén, una de la familia del material. No crea subfamilias. Las subfamilias nacen de la columna de subfamilia de su Excel de inventario (`catalogo_almacen_fuente`). En «Stock en almacén» todo puesto que la ve filtra por familia y subfamilia, y la fila dice la subfamilia; Gerencia, la Supervisión y los demás puestos no clasifican (check 554). Desde la migración `20261210300000` (entrega 2) **ajusta a mano la cantidad** de varios materiales de una familia en «Inventario por familia» (`/almacen/inventario`, en su menú después del kardex) y los guarda juntos, diciendo qué pasó (llegó material, se consumió, conteo o corrección, esta con nota) (`registrar_ajustes_de_inventario`, con `almacen.ajustar`, que solo tiene Almacén): cada cambio entra a `conteos_inventario` como ajuste del kardex, con su saldo de antes, su lote y su motivo; todo o nada, y la base lo rechaza si el saldo cambió mientras editaba. El mismo guardado otra vez no duplica. No se borra ni se corrige: se corrige con otro ajuste. En la misma pantalla, con «Clasificar» (en la cabecera de la lista) o el filtro «Falta la subfamilia», pone o cambia la subfamilia de cada material (`almacen_fijar_subfamilia`) y da de alta la subfamilia que falte (`almacen_crear_subfamilia`), las dos con `almacen.recibir`. «Cambios» lista lo ajustado a mano por familia y entre dos fechas (los 300 más recientes). Gerencia (`almacen.ver`) ve la lista y «Cambios» sin los mandos; la Supervisión y quien pide no entran (check 555 y `herramientas/banco/probar-inventario-por-familia.mjs`). Desde la migración `20261210400000` (StudioGRCI, 2026-12-10: la foto de cada producto, «como entrega aparte») **pone, cambia o quita la foto de cada material** en «Inventario por familia», tocando el cuadro al lado del nombre (`almacen_poner_foto_material` y `almacen_quitar_foto_material`, con `almacen.recibir`): la foto sube a su carpeta del bucket privado `fotos-materiales` (hasta 5 MB, achicada en el teléfono) y la base solo la acepta si la pantalla mostraba la foto vigente; la anterior queda en `material_fotos` como registro, con quién la quitó, y su archivo no lo quita nadie. Desde la `20261230500000` el inventario abre con los que tienen foto, y «Falta la foto» lista los demás. Toda cuenta activa ve la foto anotada (Gerencia, en la misma pantalla, sin cambiarla); la suelta, solo quien la subió (check 557 y `herramientas/banco/probar-foto-de-material.mjs`). Desde la migración `20261230500000` (StudioGRCI, 2026-12-22: «que no se repitan los SKU») **une dos códigos del mismo material** en «Inventario por familia» › «Repetidos» (`almacen_unir_repetidos`, con `almacen.recibir` y `almacen.ajustar`): elige cuál queda y cuánto hay en total; el otro queda inactivo con su historial, el saldo se corrige en el kardex con una fila por código y lo que venía en una OC pasa al que queda. No une uno que alguien espera (un RQ abierto, la lista de una unidad en trabajo, un préstamo por reponer, una OC a medias) ni uno de la base de oficina. «Son distintos» lo saca de la lista (`almacen_revisar_repetidos`, con `almacen.recibir`) y se puede volver a revisar. Gerencia y los demás con `almacen.ver` ven los pares sin botones (`materiales_repetidos`). El **proveedor de cada material** (`proveedores_de_materiales`: el de su última OC de planta o el que Almacén anotó; sin precios) lo ve quien tiene `almacen.ver` o `compras.ver`: en el inventario, su Excel y Reposición y, para comprar, en «Por comprar» y la OC directa; la Supervisión no (check 591 y `herramientas/banco/probar-materiales-repetidos.mjs`). Desde la migración `20261212150000` (entrega 4 del inventario por familia), cuando a un código no le alcanza lo suyo, la salida del kardex le ofrece **prestar de otro código** lo que está separado para él (`registrar_prestamo_entre_codigos`, `almacen.prestar`): elige de qué código y cuánto —tiene que sumar justo lo que falta—, escribe el motivo, y la salida y su costo van al código que lo recibe. No presta de PLANTA ni de lo que no tiene código, ni con un RQ de otro código. Ve los préstamos en «Préstamos entre códigos» (`/almacen/prestamos`) y anula, con motivo, el que no llegó a ser: solo si su salida volvió entera al almacén. |
| Costos y Materiales | `almacen.ver`, `costos.ver`, `costos.controlar_ot` | Lee el kardex y el historial de movimientos, y lo baja en Excel con los filtros de la pantalla (`/almacen/kardex/excel`, `almacen.ver`); no registra ingresos ni salidas ni carga la planilla. Consulta la valorización del almacén, los gastos del mes y la merma, sin modificarlos. Ve el costo de cada OT en soles y lo cierra cuando la OT terminó (`cerrar_costo_ot`, migración `20261001152000`): el cierre no se edita ni se borra. Desde la migración `20261017300000` eso vale para la OT sin código interno: la que tiene código se costea por su código, y ese costeo lo cierra Gerencia. No ve el precio de venta ni el margen. Comprobado con los roles reales en producción el 2026-10-01. Desde la migración `20261017300000`, como Supervisión general, lee el costo completo de cada código interno sin el precio ni el margen, y no la tabla de cierres del costeo. Desde la migración `20261020110000` ve también, en Gastos del mes, el reparto por horas de cada mes; y el total del sueldo de la oficina, sumado y sin nombres (`gastos_del_mes_oficina`, con `costos.ver`). |
| Requerimientos | `requerimientos.emitir`, `requerimientos.validar` (desde la `20261201100000`), `requerimientos.autorizar_metrado` (desde la `20261203400000`: el visto a lo que se pasa del metrado), `vehiculos.registrar`, `requerimientos.ver`, `vehiculos.ver`, `codigos_internos.gasto`, `almacen.stock`, y de lo que tenía Costos y Materiales `costos.controlar_ot`, `costos.solicitar_pago` | Registra el requerimiento de insumos (`/requerimientos`, RQ-0001-2026…): área que lo necesita, código interno de la unidad (desde la migración `20261020190000` se elige de la lista de códigos abiertos, buscando por el código, la placa o la marca; uno que no está no se envía sin confirmar «usa … como código nuevo»; PLANTA si no es para una unidad), justificación, fecha en que se necesita y una línea por insumo con descripción, cantidad, unidad y categoría del catálogo de Almacén. Nace «Por atender» y le avisa a Logística (cuentas del área LOG con `compras.crear`). Lo anula con motivo mientras Logística no lo empieza y no haya salido nada del kardex con él (si salió algo, Almacén lo entrega con faltante; migración `20261020196000`); no se edita ni se borra (`emitir_requerimiento`, `anular_requerimiento`). Registra el ingreso y la salida de vehículos de la planta (`/vehiculos`): placa, chasis o código interno, vehículo, empresa, motivo (fabricación, mantenimiento, garantía, retorno de arenado, cochera u otro), fecha y hora y observación; un vehículo no entra dos veces sin haber salido, la salida no se corrige y un ingreso mal anotado se anula con motivo (`registrar_ingreso_vehiculo`, `registrar_salida_vehiculo`, `anular_registro_vehiculo`). Las tablas `requerimientos`, `requerimiento_lineas` y `registro_vehiculos` solo se escriben por esas funciones. Cuenta: `requerimientos@metalworkperusac.com`, la que era de Costos y Materiales, con su historial (migraciones `20261012140000` a `20261012142000`). Los RQ los ven también quien tiene `requerimientos.ver` y Logística (`compras.crear`); el registro de vehículos, Gerencia, Administración y Supervisión general (`vehiculos.ver`). Comprobado con los roles reales en el banco local el 2026-10-12 (check 330 y `herramientas/banco/probar-requerimientos.mjs`). Desde 2026-10-13 el RQ pasa primero por Almacén (migración `20261013100000`): `requerimientos.ver` lo tienen también Supervisión, el jefe de Producción, Supervisión general y Almacén para ver qué está «Listo en almacén». Desde la migración `20261015160000` (2026-10-15) **ya no ve el kardex, los gastos del mes ni la valorización del almacén**: perdió `almacen.ver` y `costos.ver`, así que esas pantallas le dicen «Sin permiso» y el RLS ya no le deja leer los movimientos ni los gastos. Con eso tampoco ve el costo de cada OT (pestaña Costos, costo del expediente y margen). Ve en cambio el **gasto por código interno** (`/requerimientos/gasto-por-codigo`, `codigos_internos.gasto`): lo que salió del almacén para cada código, a su precio, y aparte las órdenes de compra sin IGV, que no se suman; sin la mano de obra ni las órdenes de servicio (`codigos_internos_gasto`, `codigo_interno_gasto`, `codigo_interno_compras`). Las líneas salen de la misma función interna que el costeo de Gerencia (`codigo_interno_lineas`), así que los dos ven los mismos números. Desde la migración `20261016110000` ya no abre la OT: la ficha vehicular y la revisión de Tesorería para la salida las lleva en cada vehículo (ver «Ficha del vehículo y revisión de Tesorería para la salida»), y la solicitud de pago de materiales que mandaba desde la OT queda en las OT que ya la tienen: las compras se pagan por factura en Adquisiciones (decisión 13). Desde la migración `20261015161000` el ingreso y la salida de un vehículo llevan **de 1 a 15 fotos** cada uno, que se achican en el teléfono y van al bucket privado `fotos-vehiculos` (`{cuenta}/{registro}/ingreso|salida/…`); no se cambian ni se borran, y las ve quien ve el registro de vehículos (`/vehiculos/{id}`). Comprobado con los roles reales en el banco local el 2026-10-15 (checks 330 y 346, y `herramientas/banco/probar-gasto-y-fotos.mjs`). Desde la migración `20261015162000` su requerimiento es el **de operación**: solo lo piden Maestranza, Producción, Acabados y Almacén; lo de oficina va en el de Administración, que lleva la administradora. Desde la migración `20261020195000` (2026-10-20) ve el **stock en almacén** (`almacen.stock`), como Supervisión, para saber qué hay libre antes de pedir; sigue sin abrir el kardex. Desde la migración `20261128100000` (2026-11-28) **no cierra el costo de la OT** aunque conserve `costos.controlar_ot`: el cierre lo hace quien además ve el costo (`costos.ver`), Costos y Materiales y Administración. Antes la función le dejaba pasar la puerta y caía dentro del cálculo con «No tiene el permiso costos.ver»; ahora recibe «No tienes permiso para cerrar el costo de la OT.» y el pendiente «órdenes terminadas con el costo sin cerrar» ya no se le cuenta (check 506; comprobado con su cuenta en producción). Desde la `20261128101000` el evento del cierre en la bitácora de la OT dice «Costo de la OT cerrado», sin el monto: la bitácora la lee todo el que ve la OT, y la cifra queda en `ot_cierres_costo`, que solo lee quien tiene `costos.ver`. Desde la migración `20261201100000` **valida el pedido de cada área** antes de que pase a Almacén (`requerimientos.validar`, ver «El pedido de las áreas pasa por Requerimientos»). Desde la migración `20261212150000` recibe el aviso de cada préstamo entre códigos de Almacén y, en «Préstamos entre códigos» (`/almacen/prestamos`, con su globo), registra el **RQ de reposición** del código dueño con el mismo material y la misma cantidad (`registrar_rq_de_reposicion`, `requerimientos.validar`), o enlaza uno que ya registró (`enlazar_rq_de_reposicion`). Cuando ese RQ queda listo en Almacén, el préstamo queda repuesto y el RQ se da por entregado sin salida (si el RQ del dueño ya se cerró, el de reposición queda listo y sale para el dueño); si lo anula, el préstamo vuelve a esperar. Mientras repone, el RQ no se corrige: pide siempre ese material y esa cantidad, aunque una devolución al proveedor parta su línea en dos. Gerencia consulta la pantalla con `almacen.ver`, sin botones. |
| Logística (Comprador) | `compras.crear`, `compras.programar_recojo`, `almacen.valorizar`, `adquisiciones.ver`, `evaluaciones.evaluar` (desde la `20261215100000`: evalúa el desempeño de la gente a su cargo y lo envía a RR. HH.; ve solo las suyas) | Desde la migración `20261015122000` ve **Adquisiciones** en lectura, en «Consultas»: desde la `20261020170000`, cada OC y OS de su RQ a su pago, con sus documentos, y en «Facturas» cada factura con sus OC y si calza con ellas; no registra, no paga ni carga guías. Da de alta el material que no está en el catálogo, sin esperar a Diseño (desde la migración `20261203100000`, DKS 2026-12-02: «Logística lo crea, Almacén lo revisa»): en «Órdenes de compra», el botón «Nuevo material» y, dentro de la línea de la OC directa o de «Por comprar», «¿No está en el catálogo? Darlo de alta» (`logistica_alta_material`, con `compras.crear` y sin `requerimientos.administracion`: Administración no lo tiene, el material de su RQ lo resuelve Almacén). Pide nombre, categoría y unidad; queda con código `PROV-…` y una nota de quién lo dio de alta, el mismo nombre en la misma unidad no se duplica, y a Almacén (`almacen.recibir`) le llega el aviso de lo que entró, con enlace a «Materiales por revisar» del kardex (migración `20261203110000`: lo confirma o lo corrige con `almacen_revisar_material`; ver la fila de Almacén). Logística tampoco corrige ni retira materiales: el catálogo sigue siendo de Diseño (`diseno.planos`, check 540); si Almacén cambia el nombre o la unidad de uno que ya está en sus órdenes de compra, le llega el aviso. Fija el precio de los materiales del almacén que nunca se compraron por el sistema (`/compras/valorizacion`). Cada precio es uno nuevo, vigente desde ese momento; el anterior queda en el historial. La valorización es suya: desde el 2026-10-01 Administración no la ve en su menú ni la abre; la consultan quienes llevan el almacén (`almacen.ver`). En Gestión de compras (`/compras/gestion`) decide qué órdenes de compra aprobadas recoge el conductor, en qué orden y con qué peso; con la guía de remisión ya cargada el peso no cambia (migración `20261015140000`). Desde la `20261020171000` programar y sacar de la lista piden `compras.programar_recojo`, que solo tiene Logística: la gestión la ven Logística y el conductor, y nadie más. Desde la `20261020210000` adjunta a cada OS su factura, boleta o recibo (con su número, que la base no deja repetir en otra OS del mismo proveedor), el contrato del trabajo u otro documento (`adjuntar_documento_servicio`, `compras.crear` o `tesoreria.pagar_servicios`; bucket privado `documentos-servicio`). No se borran: el que se adjuntó por error se anula con su motivo. `compras.crear` lo tiene también Administración; Gerencia lo perdió con la `20261020206000`. Desde la migración `20261022200000`, cuando una OC llega en partes, unas con boleta y otras con factura, anexa en «Adjuntar» la **boleta de una parte** con su número, su fecha y su monto (`documentos_compra_material.monto_de_la_parte`, `compras.crear`): la base exige que deje algo para la factura, que la OC esté aprobada y con precios, y que Tesorería no haya empezado a pagar entera la OC con boleta; a Tesorería le llega el aviso. La boleta con un pago vigente no se anula, la OC no cambia de moneda ni baja de lo que suman sus boletas, y no se anula con un pago vigente. |
| Conductor de Logística | `compras.recojo` | Su lista es `/recojos`; desde la migración `20261020171000` también abre la Gestión de compras por su dirección, sin sus controles (no está en su menú). En Recojos ve las compras que Logística le programó, en ese orden, con su peso y el PDF de su guía de remisión cuando Contabilidad la carga; una compra aprobada que Logística todavía no programa no la puede marcar «Salgo a recoger» (migración `20261015140000`), ni la que Logística corrigió y volvió a esperar a Gerencia (migración `20270105100000`): si ya había salido por ella, la termina de recoger. De cada una ve la dirección, el teléfono y el contacto del proveedor y los materiales, **sin precios**. Desde el Plan 5 (entrega 5.1, sin cambios en la base), mientras va al proveedor cada parada tiene «Abrir en el mapa» con la dirección de recojo y un «Llamar» por cada número del padrón (el anexo, la clave RPM o un número que no se reconoce no se marcan, y el texto del padrón se sigue leyendo); debajo, «Recogido y dejado hoy» con la hora de cada paso. Marca «Ya la recogí» y «La dejé en almacén»; con lo segundo Almacén recibe el ingreso pendiente de validar. Desde la migración `20261125500000` (entrega 5.2) puede sumar hasta tres fotos al marcar «Ya la recogí» (la guía firmada o el bulto; opcionales), que van al bucket privado `fotos-recojo` en la carpeta de su cuenta y de esa OC, y antes de recogerla puede marcar «No se pudo recoger» con su motivo (10 a 500 letras): la compra vuelve a «Por programar» de Logística, sale de su lista y a Logística le llega el aviso por la campana. Las fotos y el último motivo los ven él y Logística, en Recojos y en Gestión de compras. No abre compras, aprobación ni kardex (sin permiso). Lee y escribe solo por funciones (`compras_en_gestion`, `marcar_compra_recogida`, `marcar_compra_recogida_con_fotos`, `marcar_compra_dejada_almacen`, `marcar_recojo_no_logrado`, `recojo_fotos_en_gestion`, `recojos_no_logrados_en_gestion`), sin acceso a las tablas. Cuenta: `conductor@metalworkperusac.com` (migración `20261012112000`). Comprobado con el rol real en el banco local el 2026-10-12 (check 325 y recorrido con clic); la entrega 5.2, el 2026-11-25 (check 459 y `herramientas/banco/probar-recojo-con-foto.mjs`). |
| Recursos Humanos | `rrhh.personal` también lleva, desde la `20261214200000` (pedido 14 de Administración), el **recibo por honorarios del personal de la casa**: marca en la hoja de la persona que emite, con su RUC, su monto fijo y cada cuánto (`rrhh_guardar_rxh_trabajador`); carga el recibo de cada periodo con su PDF (bucket privado `rxh-personal`, `rrhh_registrar_rxh_personal`), contesta lo que Gerencia observa (`rrhh_responder_rxh_personal`) y lo anula con motivo mientras no tenga un pago vigente (`rrhh_anular_rxh_personal`); descarga el reporte por año, mes, semana o día en Excel y PDF. Las tablas `trabajador_rxh`, `rxh_personal` y `rxh_personal_pagos` solo se escriben por esas funciones y su historia en `audit_log` pide el mismo permiso (política restrictiva). El administrador del sistema los ve, pero no marca, carga, anula ni aprueba (`exigir_permiso_del_puesto`, como lo demás de RR. HH.), ni paga ni anula el pago, que es de Tesorería. `compras.directa_area` (desde la `20261204420000`: la OC directa de su área), `subcontratos.mano_obra` (desde la `20261201500000`: lleva los subcontratos de mano de obra —soldadores y demás oficios— en `/rrhh/subcontratos`, con su recibo por honorarios y el avance que Producción reporta; ver «Subcontratos y recibos por honorarios»), `rrhh.objetivos` (desde la `20261201200000`: registra, corrige y retira las funciones del MOF y los objetivos del mes de cada área en `/rrhh/objetivos`; desde la `20261201400000`, lee en `/rrhh/informes` el informe mensual que envía cada jefe y recibe el aviso de cada uno (Gerencia lo consulta con `rrhh.objetivos_ver`), sin el atajo del administrador; el jefe de cada área (`areas.jefe_id`) lee solo los de su área, para su informe mensual), `rrhh.ver_planillas`, `rrhh.gestionar_planillas`, `rrhh.personal`, `rrhh.permisos`, `asistencia.ver`, `reporte_diario.ver`, `reporte_diario.validar_rrhh`, `planilla_diaria.preparar`, `planilla_diaria.reglas` (desde la `20270126100000`: cambia cómo paga la planilla el domingo o feriado trabajado, el domingo de quien faltó y el mes de quien entra a mitad de mes; ver «Las reglas de la planilla diaria»), `rrhh.tiempos_entrega` (desde la `20261125100000`), `rrhh.tiempos_entrega_asignar` (desde la `20261125310000`, solo RR. HH.), `evaluaciones.recibir` (desde la `20261215100000`: recibe o devuelve las evaluaciones de desempeño que envía cada jefe) | Registra la ficha del personal en `/rrhh/personal` (nombres, apellidos, DNI, cargo, área, banco, tipo y número de cuenta, CCI, hora de entrada y de salida; migración `20261013160000`): la cuenta bancaria vive aparte, en `trabajador_cuentas`, y solo la lee `rrhh.personal`. Desde la migración `20261126620000` (StudioGRCI, 2026-11-26) tampoco la lee el administrador: ni en la tabla, ni en su historia de `audit_log` (política restrictiva `cuentas_solo_rrhh`), ni por `planilla_diaria_cuentas`, que queda para Tesorería y quien arma la planilla diaria; en Personal y en la hoja de la persona el administrador ve el sueldo sin la cuenta (check 482 y `probar-cuenta-solo-rrhh.mjs`). Consulta la asistencia de cualquier día y las tardanzas del mes con su descuento (`/rrhh/tardanzas`) y anula marcas con motivo, de cualquier día; desde la migración `20261020169000` es la única que lo hace, con la portería para las de hoy (Gerencia y Administración consultan, y el administrador ni anula ni marca). Desde la migración `20261015100000` la tardanza **se descuenta por veces, no por minuto**: cada 3 tardanzas en el mes calendario se descuenta el 5 % de la remuneración mensual (`rrhh_tardanzas_del_mes`; el mes siguiente empieza de cero). RR. HH. ajusta la regla —tolerancia, cuántas tardanzas por descuento y el porcentaje— con `rrhh_guardar_regla_tardanza` y ve el monto en soles; si una marca fue tardanza queda fijo al marcar (`asistencias.es_tardanza`), y el descuento del mes se calcula con la regla vigente. Desde la migración `20261015101000`, con `rrhh.permisos`, registra los **permisos** que pide cada persona en `/rrhh/permisos` (día, horas hasta 8 y para qué; `rrhh_registrar_permiso`) y los **justifica con sus horas extras reservadas**, de una vez o por partes (`rrhh_justificar_permiso`, que descuenta del saldo como un uso de «Horas extras»); un permiso se anula con motivo y lo justificado vuelve al saldo (`rrhh_anular_permiso`). Las tardanzas no se compensan con horas extras. Arma las tres planillas del mes (taller, administrativa y subcontratos) importando el Excel de planilla tal como lo saca (`/rrhh`, migración `20261001203000`): se leen todas las hojas RESUMEN del mes y año de la planilla, con sus dos formatos de boleta, y la empresa de cada persona sale de la hoja PAGOS. EsSalud se recalcula al 9 % de sueldo más horas extras y, si el Excel difiere en más de S/ 1, se usa el 9 % y queda un aviso; AFP y ONP solo avisan. Una boleta cuyo neto no cuadra no entra y se lista. RR. HH. elige a quién importa en cada planilla; una persona se cuenta una sola vez en el mes entre las tres (`importar_planilla_excel`), y reenviar la misma importación no duplica. Comprobado con el rol real en producción el 2026-10-01 (revertido). Desde la migración `20261026210000` (DKS, 2026-10-26: «Horas y ajuste al cerrar») la planilla de taller ya no se reparte por OT ni pide el 100 %: `cerrar_planilla` (con `rrhh.gestionar_planillas`) la cierra con al menos una persona, y al cerrarla la diferencia entre el costo real de cada persona y lo que ya entró por sus horas se reparte entre los códigos que trabajó, por esas horas (`codigo_interno_lineas_planilla`, dentro de `codigo_interno_lineas`); quien no tiene ficha o no cargó horas, por las horas de todos; la de la oficina no entra. Antes de cerrar lo ve en Planillas (`rrhh_planilla_al_costo`, con `rrhh.ver_planillas`), y el globo cuenta la planilla de taller de un mes pasado que sigue en borrador. Desde la migración `20261026200000` (DKS, 2026-10-26) las tardanzas (cada tres, el porcentaje de la regla de la remuneración) y los permisos que RR. HH. descuenta se restan solos: de la planilla diaria (`enviar_planilla_diaria`, la gente de taller) y del pago de la oficina (`rrhh_registrar_pago_oficina`, que recibe el sueldo del tramo y guarda lo pagado); cada resta queda en `descuentos_del_pago`, y lo restado de más se devuelve en el pago siguiente. Un permiso sin justificar se descuenta (`rrhh_descontar_permiso`) o se reporta como observación o amonestación (`rrhh_reportar_permiso`, que avisa a Gerencia), los dos con `rrhh.permisos`; el justificado con extras reservadas se paga a la hora ordinaria. Lo que falta restar lo leen `rrhh.personal` y `planilla_diaria.preparar` (`rrhh_descuentos_por_aplicar`, `rrhh_descuentos_de_tardanzas`); el recargo de las horas extras por código, `rrhh.personal` (`rrhh_recargo_extras_del_mes`, en Costeo por código). Un mes ya restado se queda con la regla de tardanzas con que se restó (`regla_cada`, `regla_porcentaje`), y un día ya restado o pagado se sigue contando con la planilla de entonces aunque la persona cambie de planilla. Desde la migración `20261026210000` la planilla de taller del mes ya no se reparte por OT: al cerrarla (con una ventana que dice cuánto entra), la diferencia entre el costo real de cada persona y lo que entró por sus horas y por el recargo de sus extras se reparte entre los códigos por esas horas (`rrhh_planilla_al_costo`, con `rrhh.ver_planillas`), desde noviembre de 2026 (`20261026230000`; la de octubre y las de antes quedan como registro); el costeo de una unidad no se cierra mientras falte cerrar la planilla de taller de un mes en que trabajó (`meses_sin_planilla_taller`). Su menú avisa de los permisos de días pasados sin justificar, descontar ni reportar. Comprobado con el rol real en el banco local el 2026-10-26 (check 445 y `probar-descuentos-del-pago.mjs`). Desde el 2026-12-12 (migración `20261215100000`, `evaluaciones.recibir`) **recibe o devuelve las evaluaciones de desempeño** que envía cada jefe; hasta entonces no las veía (decisión de la empresa, 2026-10-01). Desde la migración `20261014160000`, con `rrhh.personal`: pone en la ficha el **costo mensual** de cada persona (`trabajador_costos`, que solo lee `rrhh.personal`), carga el **tareo** —las horas de cada persona por día en cada código interno— en `/rrhh/costeo` (`rrhh_registrar_tareo`: la hora vale el costo mensual entre 240 y queda escrita en el tareo; un día no pasa de 16 horas) y ve el costo de la mano de obra por código interno; registra **observaciones, amonestaciones verbales y escritas y suspensiones** en `/rrhh/observaciones` (`rrhh_registrar_observacion`). El tareo y las observaciones no se borran: se anulan con motivo (`rrhh_anular_tareo`, `rrhh_anular_observacion`). Desde la migración `20261014180000` ve los **reportes diarios** de todos los supervisores (`reporte_diario.ver`): en cada persona, si sus horas ya están en el costeo o esperan su costo mensual. Las horas de un reporte entran al tareo con la hora de ese momento y la carga enlaza al reporte; las de una persona sin costo esperan y entran solas cuando RR. HH. se lo pone (disparador sobre `trabajador_costos`), y el costeo avisa cuáles esperan (`rrhh_horas_esperando_costo`). Anula cualquier reporte con motivo, sin plazo, salvo que sus horas ya estén en una planilla diaria vigente o sus horas extras ya decididas (primero se anula eso). Desde las migraciones `20261014201000` y `20261014202000`: da el **visto bueno de RR. HH.** a los reportes diarios o los observa; pone en la ficha la **remuneración mensual** de cada persona (`trabajador_remuneraciones`, sin aportes: de ahí sale su hora en la planilla, ÷ 240); decide las **horas extras** —lo que pasa de 8 horas en un día sumando los reportes validados— en `/rrhh/horas-extras`: las **paga** (entran a la planilla con 25 % las 2 primeras y 35 % las siguientes, regla que puede subir pero no bajar de la ley) o las **reserva** al saldo de la persona, que usa después en un permiso o descanso (`rrhh_decidir_horas_extras`, `rrhh_usar_saldo_horas`); **arma la planilla diaria** con lo validado que falta pagar y la manda a Tesorería (`enviar_planilla_diaria`, número `PD-0001-2026`; quien no tiene remuneración espera a la siguiente), la anula con motivo mientras no tenga pagos, y **entrega las boletas** que adjunta Tesorería (`entregar_boleta_planilla_diaria`). Nada de eso se borra: se anula con motivo. Desde la migración `20261020120000` (decisión de StudioGRCI, 2026-10-20: «Cada pago») pone en la ficha la **fecha de ingreso** (`rrhh_guardar_ingreso_trabajador`) y da de baja con el **último día que trabajó** (`rrhh_dar_de_baja_trabajador`; la baja por el camino de antes deja la fecha de hoy y volver a dar de alta la borra), y registra en `/rrhh/pagos-oficina` **cada pago a la gente de la oficina** con el tramo que paga, semana, quincena, mes u otros días, lo pagado y los aportes (`rrhh_registrar_pago_oficina`; se anula con motivo con `rrhh_anular_pago_oficina`, no se borra). Un pago no cruza otro de la misma persona ni cae antes del ingreso o después de la baja. Desde la migración `20261020200000` solo se registra a gente de **planilla administrativa**, sea del área que sea, y el aviso de pagos que faltan cuenta a esa gente: la de planilla de taller se costea por las horas que carga a cada unidad (DKS, 2026-10-20). Un pago ya registrado sigue contando aunque después la persona cambie de planilla. De esos pagos, por los días de cada mes, sale el sueldo de la oficina del costeo. Desde la migración `20261020163000` el **costo por hora y el DNI** de cada persona viven en `usuario_datos_reservados`, fuera de `usuarios` (que lee toda cuenta): los lee Recursos Humanos (`rrhh.personal`) y quien administra el personal (`usuarios.gestionar`). Su copia en la auditoría pide lo mismo. Desde la migración `20261020165000` (decisión de StudioGRCI, 2026-10-20: «debe ser rrhh no administracion en todo caso admin solo visualizaria») **los pone y los cambia solo Recursos Humanos**, en `/rrhh/cuentas` («DNI de las cuentas»; desde el 2026-10-26 ya no pide el costo por hora, que ningún código usaba: el costo sale del tareo de los supervisores); el administrador los ve ahí y en Personal, sin campos para cambiarlos, y `crear_personal` con DNI o costo le responde que los pone RR. HH. El **DNI de la ficha del personal** (`trabajadores.dni`) tampoco se lee ya de la tabla: la columna queda fuera del permiso por columna de `authenticated`, y RR. HH. lo lee con `rrhh_dni_de_trabajadores` (también en las tardanzas del mes; para los demás sale vacío). Gerencia y Administración ven al personal sin DNI. Desde la migración `20261125100000` (DKS, 2026-11-25) **lleva los tiempos de entrega por código interno** (`/rrhh/tiempos-de-entrega`, con `rrhh.tiempos_entrega`): cada código sin entregar con la fecha de entrega al cliente de su OT, sus etapas con la fecha comprometida y lo real, lo que cada área reportó y su semáforo (rojo vencido, ámbar hoy o a 3 días hábiles o menos, verde a tiempo; lo decide la base con el calendario laboral, `semaforo_de_fecha`). Solo lectura, por `tiempos_de_entrega_codigos`, `tiempos_de_entrega_etapas` y `tiempos_de_entrega_actividades`: no lee `codigo_etapas` ni entra a las funciones de Diseño, y no ve planos, materiales ni costos. Las fechas las sigue poniendo Diseño y marcando el supervisor del área. Comprobado con el rol real en el check 461. Desde la migración `20261125310000` (entrega 2 del mismo plan) **asigna quién lleva cada etapa** con `rrhh.tiempos_entrega_asignar`, que no tiene ningún otro puesto ni el administrador (`exigir_permiso_del_puesto`): en el detalle de cada código, «Asignar persona», «Cambiar» o «Dejarla sin nadie» (`asignar_responsable_de_etapa`, `quitar_responsable_de_etapa`; una persona activa por etapa sin terminar, y la anterior queda en `etapa_responsables` con quién y cuándo la quitó, sin borrarse). Ve lo de cada persona en «Por persona» (`/rrhh/tiempos-de-entrega/personas`, `tiempos_de_entrega_por_persona`, con `rrhh.tiempos_entrega`): sus etapas sin terminar con su semáforo, lo vencido primero. Gerencia y Gerencia de Producción lo consultan sin asignar; Diseño, los supervisores y quien sigue los códigos ven «La lleva: …» junto a cada etapa (`responsables_de_etapas`, con `puede_ver_codigos_de_diseno`), sin DNI. Las fechas siguen siendo de Diseño. Comprobado con el rol real en el check 462 y con clic en el banco (`probar-quien-lleva-cada-etapa.mjs`). Desde la migración `20261201300000` (StudioGRCI, 2026-12-01: «que recursos humanos sea la creadora de las etapas por area») **reparte las etapas por área** de cada código, con `rrhh.tiempos_entrega_asignar`, en el detalle del código: le da a cada área con un supervisor que marque su avance (`areas_para_repartir_etapas`; a Diseño no, que solo consulta) su etapa con inicio y fecha comprometida, o el par Habilitado y Ensamblaje (`guardar_etapa_codigo`, `par_de_etapas_codigo`); con «Cambiar» mueve la fecha, como la de entrega de la OT: mover una ya puesta pide el motivo, que queda en `codigo_etapa_cambios_de_fecha` con quién y cuándo (la leen RR. HH., Gerencia y Diseño; `tiempos_de_entrega_cambios_de_fecha`), la etapa guarda la primera en `fin_plan_inicial` y la pantalla dice de cuál a cuál se movió (`tiempos_de_entrega_primera_fecha`); la ordena y la quita mientras no tenga subetapas (`mover_etapa_codigo`, `quitar_etapa_codigo`). Al área le llega el aviso de la etapa nueva, de cada cambio de fecha con su motivo, de la que pasa a otra área (también a la que la pierde) y de la que se quita; a RR. HH., el de cada etapa terminada. El administrador consulta: no arma, ni mueve, ni quita. En su panel, «Te toca» le muestra los códigos sin etapas repartidas y los vencidos. Comprobado en el check 525 y con clic en el banco (`probar-rrhh-reparte-etapas.mjs`). Desde la migración `20261126315000` (entrega 3) **el sistema le avisa solo**: cada día laborable a las 7:00 a. m. (pg_cron, `revisar_tiempos_de_entrega`, cerrada a la gente) le deja en la campana cada etapa que pasa a ámbar y cada una que vence, con quién la lleva, y le recuerda cada 2 días hábiles la que sigue vencida; el mismo aviso le llega al supervisor del área de la etapa (`codigos_internos.area` y su área), que lo abre en «Planos». A Gerencia y Gerencia de Producción (`rrhh.tiempos_entrega` sin asignar) les llega la etapa que vence y, los lunes, un resumen con los códigos vencidos, por vencer y las etapas sin nadie a cargo. Cada aviso queda en `tiempos_entrega_avisos` (lo leen quienes ven los tiempos) para no repetirlo; si cambia la fecha, se avisa de nuevo. Comprobado en el check 476 y en el banco (`probar-avisos-de-tiempos.mjs`). Desde el plan 13 (entrega 13.1, sin migración) **la hoja de cada persona** (`/rrhh/personal/[id]`, desde el nombre en Personal, Tardanzas y Observaciones) junta por mes, día por día, sus tardanzas una por una, sus permisos, sus observaciones y amonestaciones y lo que se le pagó (su parte de cada planilla diaria y cada pago de la oficina). Cada parte se pide solo con el permiso de su pantalla: la hoja entra con `rrhh.personal` o `asistencia.ver`, los permisos con `rrhh.permisos` o `asistencia.ver`, y los pagos, la cuenta, el DNI, lo que gana y lo que cuesta, solo con `rrhh.personal`. Gerencia y Administración la abren desde Tardanzas u Observaciones (Gerencia, también desde Personal, que tiene en su menú desde el #190) y ven tardanzas, permisos y observaciones sin soles, sin cuenta y sin el costo (`probar-hoja-de-la-persona.mjs`). Desde la migración `20261126610000` (plan 13, entrega 13.3) cada planilla del mes lleva su **recorrido** (`recorrido_de_planillas`: creada, cada Excel importado, lo agregado a mano, lo quitado y el cierre, con el puesto y la hora; en preparación la tiene RR. HH. y se dice hace cuántos días) y, mientras está en preparación, **lo que falta para cerrarla** (`planilla_lo_que_falta`: de la de taller, los reportes diarios del mes sin el visto de RR. HH. u observados, solo a quien tiene `reporte_diario.ver`; de la de taller y la administrativa, quien no tiene cuenta bancaria o ficha, sin mostrar la cuenta; desde la `20261126620000`, «sin cuenta» solo con `rrhh.personal`, y el administrador ve solo «sin ficha»). Las dos las lee quien tiene `rrhh.ver_planillas` (hoy solo RR. HH.; el administrador mira); Gerencia y Almacén no. Lo que falta avisa y no frena `cerrar_planilla`; una planilla cerrada sigue sin editarse (check 474). Desde la migración `20261126520000` (DKS, 2026-11-26) también avisa la fecha de entrega al cliente de la OT (`revisar_entregas_al_cliente`): a Recursos Humanos al pasar a ámbar, también a Gerencia al vencer, y a Recursos Humanos un recordatorio agrupado cada 2 días hábiles; y el código cuya única OT está anulada sale del tablero y deja de avisar. La primera corrida junta en un solo aviso, a Recursos Humanos y Gerencia, las entregas que ya venían vencidas. Comprobado en el check 477. Desde las migraciones `20270107100000` a `20270107140000` (StudioGRCI, 2026-12-23): **justifica una tardanza con su motivo** (`rrhh_justificar_tardanza`, con `rrhh.personal` y sin el atajo del administrador; la marca queda con su hora y deja de contar), en `/rrhh/tardanzas`, donde ve al lado el permiso que la persona tenía ese día; Gerencia y Administración lo consultan. El motivo va en su propia tabla (`tardanzas_justificadas`), que lee quien lee los permisos: Portería, que lee las marcas, no lo ve. Quien es de planilla de taller y **cobra con recibo por honorarios no entra en la planilla diaria** (`planilla_diaria_fuera_por_recibo`, con `planilla_diaria.preparar`, dice a quién deja fuera), sus horas extras se suman a su recibo o se reservan —al cargarlo se ve lo que hay por sumar, también lo que se le restó de más antes de cobrar así (`rxh_personal_por_sumar`, con `rrhh.personal` o `contabilidad.cargar_rxh`; a Contabilidad, sin lo que vale), y con una casilla se dice que el monto ya lo lleva: queda anotado con ese recibo, y lo que no se marca sigue esperando—; del taller o de la oficina, ningún pago le resta tardanzas ni permisos, y su recibo no se registra por días que ya están en una planilla vigente. La planilla diaria **paga el mes completo**, con domingos y feriados. **Quita la planilla del mes que creó por error** (`quitar_planilla_en_borrador`, con `rrhh.gestionar_planillas`), solo en borrador y sin personas. Quien pasa del taller a la oficina cobra cada día una sola vez: el pago de la oficina no acepta los días en que era del taller, los haya enviado ya la planilla diaria o no, y Pagos de la oficina propone los que faltan (`rrhh_dias_de_taller_de_la_oficina`, con `rrhh.personal`). Comprobado en los checks 670 a 675 y con clic en el banco (`probar-mes-completo-recibo-y-tardanza-justificada.mjs` y `probar-de-taller-a-la-oficina.mjs`). |
| Portería (subcuenta de RR. HH.) | `asistencia.marcar` | Solo ve `/rrhh/asistencia`, pensada para el celular: busca a la persona por nombre, o por los 8 dígitos de su DNI sin ver el DNI de nadie (desde la migración `20261020165000`, `asistencia_buscar_por_dni`: la base responde de quién es, solo con el número completo y solo personal activo), y marca su ingreso y su salida; la hora la pone la base (Lima). Un ingreso posterior a la hora de entrada de esa persona, pasada la tolerancia, queda marcado como tardanza con sus minutos (`marcar_asistencia`); desde la migración `20261015100000` no lleva soles: el descuento sale del mes, cada 3 tardanzas. Ve nombres, cargo y horario, nunca cuentas bancarias; anula solo marcas de hoy. Cuenta `porteria@metalworkperusac.com`. |
| Mantenimiento | `equipos.gestionar`, `equipos.asignar`, `equipos.ver`, `averias.atender`, y desde la `20261126996000` `mantenimiento.ots`, `requerimientos.area`, `reporte_diario.registrar` | Puesto nuevo (migración `20261125160000`, área MNT). Lleva el padrón de equipos en `/equipos`: da de alta, corrige, cambia el estado (operativo, con observación, parado), anota quién tiene cada equipo, da de baja con motivo y reactiva, y agrega categorías. Desde la migración `20261126100100` recibe en la campana cada avería que se reporta, las ve todas en `/averias` y anula con motivo el reporte mal hecho; desde la `20261126950000` las atiende por gravedad y días en espera: diagnóstico, RQ de los repuestos, trabajo hecho y horas parado, y al cerrar el equipo vuelve a operativo (ver «Las averías de equipos»); desde la `20261126995000` confirma la que cerró si quien la reportó ya no tiene cuenta (también puede el responsable del área), y ve la historia de cada equipo. Desde la `20261126996000` lleva también el **mantenimiento de las unidades de los clientes**: ve sus OT de mantenimiento sin montos en `/mantenimiento`, pide sus materiales con el RQ de operación de su área por el N.º de la OT y sube su reporte diario con su gente (ver «Mantenimiento de unidades»). No ve costos ni compras, y no abre la OT; la excepción, desde la `20261127190000`, es el gasto operativo de su área (`gasto_operativo.area`, ver «El gasto operativo por área»). La cuenta del puesto la crea el administrador del sistema. |
| Control de calidad | `calidad.inspeccionar`, `codigos_internos.seguimiento`, `ordenes.listar`, `ordenes.ver`, `produccion.ver`; `garantias.causa` (desde la `20261126991000`: anota la causa del reclamo de garantía terminado) | Desde la migración `20261126700000` (entrega A.1): inspecciona cada etapa por código interno, conforme o no conforme, con observación y fotos; lo no conforme le llega al área, que lo marca corregido, y Calidad lo levanta o lo vuelve a observar. Anula con motivo. No detiene la etapa siguiente. Ver «Calidad: la inspección por código interno y etapa». |
| Tramitador | `tramites.gestionar` | Desde la migración `20261126997100` (plan «El puesto de Tramitador», entrega 1, StudioGRCI 2026-11-26), en el área de Administración: registra los trámites de las unidades (tarjeta de propiedad, placas, certificados) y de la empresa (licencias, SOAT, permisos) con su número `TR-0001-2026`, anota en qué va cada uno, mantiene el catálogo de tipos y pide su anulación. No ve clientes, unidades ni OT por sus pantallas: elige la unidad desde el registro. Ver «Trámites: el Tramitador». Desde la migración `20261203300000` (StudioGRCI, 2026-12-03), en el trámite de una unidad ve su **ficha técnica** —las medidas generales y las vistas que Diseño adjunta a la OT— y abre cada archivo (`/ficha-tecnica/{id}`), en solo lectura: `puede_ver_ficha_tecnica()` le da esas filas de `ot_adjuntos` —solo las de una OT que no está anulada, `puede_ver_ficha_de_orden`— y `ficha_tecnica_de_unidades` las busca por la unidad, sin nada más de la orden: la ficha de la OT del trámite si la tiene; si no, la de otra OT de la unidad, y la tarjeta lo avisa. No ve el PDF de la OT ni adjunta o quita la ficha. La misma tarjeta les sale a quienes ya veían la ficha por abrir la OT (Administración, Gerencia, Gerencia Comercial y Ventas). Desde la migración `20261231100000` (StudioGRCI, 2026-12-23) pone, cambia y quita el diseño de cada código interno (una imagen o el PDF del plano) en `/tramites/disenos` y en la documentación de cada unidad; los demás lo miran. Ver «El diseño de cada código interno». |

## Compras y almacén: proveedores, aprobación y stock mínimo

Migraciones `20261012100000_padron_de_proveedores`,
`20261012101000_aprobacion_de_compras` y `20261012102000_stock_minimo`.
Comprobadas con los roles reales en el banco local el 2026-10-12 (check 324 y
recorrido de pantallas). **Falta aplicarlas y comprobarlas en producción.**

| Qué | Quién | Cómo lo exige la base |
| --- | --- | --- |
| Ver el padrón de proveedores (`/proveedores`) | Quien tiene `proveedores.ver`: Logística, Gerencia, Contabilidad, Almacén, Costos y Materiales, Supervisión general y Tesorería | Política `ver_proveedores` |
| Registrar, corregir, dar de baja y reactivar un proveedor | `proveedores.editar`: Logística y Contabilidad (Gerencia lo tuvo hasta la `20261126310000`: ahora los consulta con `proveedores.ver`). Un proveedor no se borra: se da de baja | Políticas de `proveedores` con el mismo permiso que la acción; el RUC se valida con su dígito verificador (`ruc_es_valido`) |
| Ver las cuentas bancarias de los proveedores (banco, número, titular, moneda) | `proveedores.ver_cuentas`: Logística, Gerencia, Contabilidad, Tesorería y, desde la `20261212140000`, Administración, que la revisa en cada orden de servicio. Almacén, Costos y el conductor ven el proveedor pero no sus cuentas; la OC en PDF les sale sin cuenta | Política `ver_proveedor_cuentas` |
| Registrar o corregir las cuentas bancarias y la dirección de recojo de un proveedor | `proveedores.editar`. Una cuenta no se borra: se da de baja al quitarla de la lista | `guardar_cuentas_proveedor`; políticas de escritura de `proveedor_cuentas` con el mismo permiso |
| Decir si la OC viene con factura o sin factura, y su código interno; corregirlos después | `compras.crear`. Sin factura igual se adjunta un comprobante (boleta, nota de venta o recibo). Con el comprobante adjunto ya no se cambia lo de la factura | `emitir_compra_directa` y `emitir_compra_agrupada` con `p_con_factura` y `p_codigo_interno`; `fijar_datos_compra` |
| Emitir una orden de compra | `compras.crear`. El proveedor se elige del padrón; la compra ya no acepta un nombre escrito a mano | `emitir_compra_agrupada`; `crear_compra_agrupada` y `crear_orden_compra_material` quedan cerradas para `authenticated` |
| Fijar la regla de aprobación: si se pide, desde qué monto en soles sin IGV y qué puesto aprueba | `compras.configurar_aprobacion`: solo Gerencia | `fijar_regla_aprobacion_compras`. La regla arranca **apagada** (S/ 5,000, Gerencia) |
| Aprobar o rechazar una compra que pasó el monto | Quien ocupa el puesto que fija la regla (`es_aprobador_compras`), sin permiso aparte. Rechazar pide motivo y suelta las líneas para otra orden | `aprobar_compra`, `rechazar_compra`. La que ya estaba aprobada y Logística corrigió vuelve a esperar con lo que ya le pasó (migración `20270105100000`, check 651): por recoger o con el conductor en camino se rechaza, sale de su lista y él recibe el aviso; ya recogida, ya en Almacén, con guía vigente, con factura de Contabilidad, con la boleta de una parte o con un pago, no se rechaza, y el mensaje dice la salida. Desde la `20270110100000` aprobar y rechazar llevan lo que la tarjeta mostraba —sus insumos con cantidades y precios, la moneda, si va con factura, el pago, la unidad de sus requerimientos, la entrega y, desde la `20270110130000`, el código interno de la orden misma (la directa, la de un área y la de antes del 16/10/2026)—: si la OC cambió entretanto no se decide nada, y la tarjeta dice qué cambió (`decidir_compra_segun_lo_visto`). Mientras espera, la base no deja entregarla ni recibirla en almacén; la ruta del PDF la entrega con la marca POR APROBAR – NO ENVIAR AL PROVEEDOR, y a la rechazada no (409) |
| Anular una OC ya aprobada (o sin aprobación), en «Aprobadas que se pueden anular» de `/compras/aprobacion` | Quien ocupa el puesto que aprueba las compras (`es_aprobador_compras`), con motivo de 10 a 500 caracteres (decisión de DKS del 21/10: «Sí, con motivo»). Solo mientras el conductor no la recogió, no entró a Almacén, no tiene guía, factura de Contabilidad ni anexo de factura vigentes, y lo que Tesorería pagó por la boleta ya volvió entero (la OC «Devuelta» se anula igual); la OC con boleta aprobada antes del 20/10, que se dio por pagada fuera del sistema, no se anula hasta que Tesorería la pase a su lista con «No se pagó» | `anular_orden_compra` y `compras_que_se_pueden_anular` (migración `20261022150000`); por qué no se puede, `motivo_para_no_anular_compra` (interna). Sus líneas vuelven a quedar por comprar, sale de la lista del conductor (a él y a Logística les llega el aviso) y deja de sumar en el costeo. La OC no se borra: queda congelada con quién, cuándo, el motivo y sus líneas (`lineas_anuladas`), y no se le cuelgan pagos, devoluciones, documentos, guías, recojo ni ingresos. Su PDF sale con la marca ANULADA |
| Emitir una orden de compra directa, sin requerimiento ni OT (`/compras/ordenes`) | `compras.crear`. Proveedor del padrón, materiales del catálogo de Almacén y motivo obligatorio. Lleva número `OC-…-MW` de la serie de la empresa. La factura se adjunta al emitir o después, desde la lista | `emitir_compra_directa`. La directa **siempre** espera aprobación, esté la regla encendida o no |
| Mandar una compra a recojo | `compras.crear`. Toda compra va sola al conductor cuando está lista: al aprobarla Gerencia o, si no necesita aprobación, al emitirse con todos sus precios. «Mandar a recojo» (en Órdenes de compra y en Atención de materiales) queda para las compras de antes. Exige un conductor activo | `mandar_compra_a_recojo`. Mientras el conductor la tiene, la base no deja marcarla entregada por otro camino. La pantalla ya no ofrece «Entregar compra a Almacén» |
| Programar el recojo: peso de la OC y su lugar en la lista del conductor; sacarla de la lista (`/compras/gestion`) | `compras.programar_recojo`: solo Logística (desde la migración `20261020171000`; antes `compras.crear`, que también tiene Administración, y Gerencia hasta la `20261020206000`). Solo mientras la OC está «Por recoger»; con guía de remisión cargada el peso no cambia | `programar_recojo`, `quitar_recojo_de_la_lista`. La gestión (`compras_en_gestion`) y la tabla `programacion_recojo` las leen Logística, el conductor y, desde la `20261126310000`, Gerencia en consulta (`compras.ver_gestion`, sin programar); su auditoría la leen solo Logística y el conductor (Gerencia, con `auditoria.ver`, no la lee); al programarla avisa al conductor y a Contabilidad, a quien su aviso lleva a Adquisiciones. La base no deja al conductor salir a recoger una OC que no está en su lista |
| Cargar y anular la guía de remisión de la OC (desde la migración `20261020171000`, en la fila de la OC en `/adquisiciones`; antes en `/compras/gestion`) | `compras.guia_remision`: Contabilidad. Exige que Logística haya puesto el peso; una sola guía vigente por OC; la anulada queda con motivo, quién y cuándo, y no se borra | `cargar_guia_remision` (comprueba el PDF en el bucket privado `guias-remision`), `anular_guia_remision`; qué OC esperan su guía, `guias_por_emitir`. Ven la guía y su PDF Logística, el conductor y quien lee Adquisiciones (Contabilidad, Tesorería y Gerencia); el peso y el lugar en la lista, solo Logística, el conductor y Contabilidad |
| Marcar recogida y dejada en almacén (`/recojos`) | `compras.recojo`: el conductor | `marcar_compra_recogida`, `marcar_compra_dejada_almacen`. Al dejarla crea una fila por línea en `ingresos_pendientes_almacen` y avisa a quien tiene `almacen.recibir`. Desde la migración `20261125500000`, «Ya la recogí» va por `marcar_compra_recogida_con_fotos`, con hasta tres fotos opcionales en el bucket privado `fotos-recojo` (`recojo_fotos`; solo las que subió él, en la carpeta de su cuenta y de esa OC, y solo sobre una OC de su lista). La foto anotada no se borra ni se cambia. La que se subió y no quedó anotada la quita la pantalla al cerrar la ventana sin marcar; si la pestaña se cierra antes, queda suelta en el bucket, sin que la lea nadie más que quien la subió. Las tablas no se auditan: Gerencia, que lee la auditoría, no las lee. Las leen el conductor y Logística por `recojo_fotos_en_gestion`, con enlace firmado |
| «No se pudo recoger» (`/recojos`), con motivo de 10 a 500 letras | `compras.recojo`: el conductor, solo sobre una OC de su lista que todavía no recogió (Pendiente de recojo o En recojo) | `marcar_recojo_no_logrado` (migración `20261125500000`). La OC vuelve a «Por recoger», sale de la lista del conductor y a Logística (`compras.programar_recojo`) le llega el aviso por la campana; si ya había salido, la hora de salida queda con el aviso (`recojos_no_logrados`, que no se borra ni se corrige) y se muestra junto al motivo. El mismo envío repetido entra una vez. Logística y el conductor leen el último motivo por `recojos_no_logrados_en_gestion` |
| Devolver al proveedor lo que llegó malo de una compra (`/almacen/kardex`, «Devolver al proveedor»), diciendo si lo repone | `almacen.recibir`: Almacén. Solo de un ingreso de compra (no legado), hasta lo que entró menos lo ya devuelto y sin pasar el saldo del almacén: lo que salió al taller vuelve primero como devolución del taller. Pide guía o documento y motivo de 10 a 500 caracteres. Sale del kardex como egreso y no se corrige ni se anula (decisión de DKS del 22/10, migración `20261022185000`) | `devolver_al_proveedor`. La OC vuelve a esperar lo que se repone; el RQ que ya estaba listo vuelve a «en atención» si le falta. Avisa a `compras.crear` y, sin reposición, a `adquisiciones.registrar` («Espera la nota de crédito»). Ningún `grant` de escritura sobre `movimientos_materiales` |
| Recibir la reposición de lo devuelto («Esperan reposición» en el kardex) | `almacen.recibir`: Almacén, hasta lo que falta reponer | `recibir_reposicion`: entra como ingreso de compra de la misma línea de OC, ligado a la devolución |
| Decir que el proveedor ya no repone lo devuelto («No lo repone», en el kardex o en `/compras/ordenes`) | `almacen.recibir` o `compras.crear`: Almacén o Logística, con motivo de 10 a 500 caracteres. No vuelve atrás | `dejar_de_esperar_reposicion`. Lo que falta vuelve a la lista de Logística como un insumo nuevo del mismo RQ («Se compra otra vez»), sin OC, y el RQ espera esa compra; si el RQ ya se entregó, solo avisa a Logística y a quien lo emitió. Avisa a Contabilidad de la nota de crédito |
| Decir que lo que falta de una compra ya no va a llegar («Ya no va a llegar», en `/compras/ordenes`, material por material) | `compras.crear`: Logística, con motivo de 10 a 500 caracteres. Administración no, aunque tenga `compras.crear` para su RQA. No vuelve atrás | `dejar_de_esperar_lo_que_falta` (migración `20270122100500`). Solo de la compra que ya empezó a llegar, que no lleva el conductor y que Almacén ya validó; la de un área la recibe su área. Lo que le falte al RQ vuelve a la lista de Logística como un insumo nuevo del mismo RQ («Se compra otra vez»), y quien lo pidió recibe el motivo; Almacén, que no lo espere; Contabilidad o Tesorería, cuánto vale lo que no llegó. Lo pedido y el total de la OC no cambian. Lo que falta lo lee `compras_que_llegaron_incompletas`, con el mismo permiso; lo que ya no llega, con su motivo, `lo_que_no_llego_de_las_compras`: los mismos puestos que leen la OC, también Costos, que no lee sus líneas |
| Cambiar qué pasa con lo que una OC no alcanza a comprar («Comprar lo que falta» o «Cambiar lo que falta», en su fila de `/compras/ordenes`) | `compras.crear` y poder comprar esos requerimientos (`rq_exigir(tipo, 'COMPRAR')`): Logística el de operación, Administración el suyo (RQA) | `cambiar_lo_que_no_se_compra` y, para leerlo, `insumos_de_las_compras` (migración `20270122120000`). También con la OC ya recibida; la cantidad y el total de la OC no cambian. Con «Se compra después», lo que falta sigue en «Por comprar» como otro insumo del mismo RQ. Almacén no deja listo ese RQ sin una nota de al menos 10 caracteres |
| Registrar la nota de crédito del proveedor contra su factura (`/adquisiciones`, pestaña «Facturas»: «Nota de crédito» en la factura o en «Esperan nota de crédito») | `adquisiciones.registrar`: Contabilidad. Por lo devuelto (ligada a una devolución sin reposición; la que se iba a reponer sale para elegir cuando Almacén o Logística marcan «No lo repone») o por un descuento. Pide número, fecha, total con IGV, motivo y el PDF (bucket privado `notas-credito`). Un mismo número vigente no entra dos veces para el mismo proveedor (decisión de DKS del 22/10, migración `20261022190000`) | `registrar_nota_credito`. La factura baja sola (`pagos_adquisicion` con `nota_credito_id`, sin caja); lo que no cabe en su saldo queda a favor y avisa a `tesoreria.registrar_pagos`. El descuento baja el costeo de los códigos internos de sus OC; la devolución ya lo bajó al salir del kardex. El `insert` directo está cerrado |
| Anular una nota de crédito mal registrada | `adquisiciones.registrar`: Contabilidad, con motivo de 10 a 500 caracteres. No mientras el proveedor haya devuelto dinero de ella: primero Tesorería anula esa devolución | `anular_nota_credito`. La factura vuelve a deberlo, se quitan los descuentos que hizo en otras facturas y la devolución que cubría vuelve a esperar su nota. No se borra |
| Anular un comprobante de compra mal registrado, o descartar un borrador (desde la migración `20270122110000`, en `/adquisiciones`, pestaña «Facturas») | `adquisiciones.registrar`: Contabilidad, con motivo de 10 a 500 caracteres. Solo sin pagos de Tesorería, sin nota de crédito vigente, sin un descuento de otra nota y sin lo tomado a mano de una boleta: la pantalla y la base dicen quién lo quita primero. No vuelve atrás | `anular_adquisicion`. Queda tachado con quién, cuándo, por qué y de qué OC era; suelta sus OC, que vuelven a esperar su factura, y su número queda libre. Tesorería recibe el aviso si ya lo tenía por pagar. Nadie lo pasa a «Anulado» por otro camino (`fn_proteger_adquisicion`). No se borra. Comprobado con los roles reales en el check 654 y con clic en el banco (`probar-anular-factura-de-compra.mjs`) |
| Descontar de otra factura del proveedor lo que la nota tiene a favor (`/tesoreria/por-pagar`, «Notas de crédito a favor») | `tesoreria.registrar_pagos`: Tesorería. Solo de otra factura del mismo proveedor y moneda que todavía debe, no de la suya, hasta su saldo y lo que queda a favor | `descontar_nota_credito`, sin mover la caja; la factura que se puede descontar lo dice en su tarjeta y en su ventana de pago; `quitar_descuento_nota_credito` lo deshace con motivo. Las facturas posibles, `facturas_para_la_nota` |
| Registrar que el proveedor devolvió el dinero de la nota | `tesoreria.registrar_pagos` y `tesoreria.caja`: Tesorería, con la constancia (bucket `notas-credito`) y la cuenta a la que entró, hasta lo que queda a favor | `registrar_reembolso_nota_credito`: deja su ingreso en la caja diaria (origen «Devolución de proveedor (nota de crédito)»). `anular_reembolso_nota_credito` lo anula con motivo, y el ingreso con él |
| Emitir una orden de servicio (`/compras/servicios`) | `compras.crear`. Número `OS-…-MW`; código interno obligatorio (PLANTA si no es para una unidad); si lleva IGV (desde la `20270129100000`: marcado de entrada; sin él el total es el monto y no hay detracción); con IGV, detracción obligatoria: el tipo de SUNAT o «no sujeta» con motivo; OT y área opcionales. Siempre espera aprobación | `emitir_orden_servicio` (la firma de 16 parámetros, con `p_lleva_igv`; la de 15 queda para las pantallas abiertas de antes y emite con IGV); `avanzar_orden_servicio` (en ejecución, conforme, anulada con motivo). No se borra, y desde la `20270104100000` no se anula mientras Tesorería no anule lo que ya pagó de ella. La base guarda el porcentaje y el mínimo de ese día y calcula `total_con_igv_pen` (el monto, si no lleva IGV) y `detraccion_monto` (soles enteros, si el total con IGV pasa del mínimo) |
| Corregir el código interno, si lleva IGV o la detracción de una orden de servicio | Código: `compras.crear` (Logística), hasta la conformidad. Si lleva IGV (desde la `20270129100000`): solo `compras.crear`, también en la conforme o pagada (la de caja chica se descubre al rendirla); no se quita si ya se depositó su detracción o si el proveedor cobró más que el monto, y la que Gerencia aprobó sin IGV no pasa a llevarlo: se anula y se emite otra. Detracción: `compras.crear` o `compras.detraccion` (Contabilidad), hasta que Tesorería la deposita o paga la orden; de ahí en más, solo el motivo de la «no sujeta» (desde la `20270104100000`; si está mal, Tesorería anula primero ese pago), y nunca a una con la que el proveedor ya habría cobrado de más. La anulada y la rechazada no se corrigen | `corregir_orden_servicio`. Ven la OS y su detracción Logística, Contabilidad, Gerencia, Tesorería (`tesoreria.ver_documentos`) y Costos. Los tipos y porcentajes de SUNAT están en `detracciones_servicio`, que solo se cambia por migración |
| Descargar el PDF de una orden de servicio para entregarlo al contratista (`/compras/servicios/[id]/pdf`, botón «PDF» de la lista) | Quien lee las OS: `compras.ver`, `compras.crear`, `compras.detraccion`, `tesoreria.ver_documentos`, `costos.ver` o el puesto que aprueba las compras; sin eso va a «sin permiso». Sale solo la aprobada; la anulada después de aprobada sale con la marca ANULADA, su motivo, quién y cuándo. La por aprobar, la rechazada y la anulada antes de aprobarse responden 409 y no tienen botón (decisión de DKS: «Con su PDF») | La ruta lee la OS con la sesión (política `ver_ordenes_servicio`) y la OT y la unidad por `ordenes_servicio_listado`, porque Almacén y otros que leen las OS no leen `ordenes_trabajo` ni `unidades`. Los nombres de quien emitió, aprobó y anuló salen de `usuarios`, que lee toda cuenta activa. Sin migración |
| Ver la bandeja de aprobación (`/compras/aprobacion`), con órdenes de compra y de servicio | El aprobador, Gerencia y quien tiene `compras.ver` (solo lectura) | `documentos_por_aprobar`; la OS se aprueba con `aprobar_orden_servicio` (desde la `20270110100000`, con el código interno, si lleva IGV, la detracción y la entrega que se vieron: si algo cambió, no se decide y se dice qué; `decidir_servicio_segun_lo_visto`) y se rechaza con `rechazar_orden_servicio`. La que Logística anula queda 30 días a la vista como anulada, con quién y por qué (`20270110140000`) |
| Revisar el stock del requerimiento insumo por insumo (`/requerimientos/atencion`, «Revisar stock») y, cuando llega lo comprado, dejarlo listo en almacén | `almacen.recibir`: Almacén | `rq_revisar_stock` (desde la migración `20261015162000`): cuánto tiene de cada insumo, de 0 a lo pedido. Con todo, el RQ queda listo y avisa al supervisor del área y a quien lo emitió; si falta algo, a quien compra le llega solo lo que falta. `rq_marcar_sin_stock` y `rq_marcar_listo_en_almacen` siguen para las pantallas viejas: sobre un RQ por revisar anotan nada o todo |
| Entregar el RQ al área, anotando quién lo recogió | `almacen.despachar`: Almacén | `rq_marcar_entregado`; cierra el RQ y lo congela. Desde la migración `20261020196000` no pasa mientras falte registrar en el kardex la salida de algún insumo (lo pedido menos cada salida, menos lo devuelto) y dice cuál; en «Atención» el RQ listo dice «Falta la salida de N insumos» y lleva a la salida del kardex con su ítem elegido (check 416, `herramientas/banco/probar-circuito-rq.mjs`). Un RQ anulado responde que se anuló |
| Entregar el RQ con faltante, cuando lo que falta ya no va a salir del kardex | `almacen.despachar`: Almacén | `rq_entregar_con_faltante` (migración `20261020196000`): pide quién lo recogió y por qué lo que falta ya no sale (de 10 a 500 caracteres). Anota en el RQ qué no salió (`faltante_al_entregar`) y el motivo (`motivo_del_faltante`), que Requerimientos ve en su lista, y le avisa a quien lo pidió. Si ya salió todo, entrega sin faltante. Requerimientos no lo puede usar (check 416) |
| Anotar que una salida de un RQ **no llegó** o **llegó incompleta** (plan 2, entrega 2.2) | Quien registró el RQ; en uno de operación, `requerimientos.emitir` (Requerimientos; el colaborador de Diseño solo en los suyos) y `requerimientos.area` del área que lo pidió (su supervisor); en uno de Administración, `requerimientos.administracion`. Nunca quien tiene `almacen.despachar` (Almacén) | `anotar_conformidad_salida` (migración `20261126521000`), por `puede_anotar_conformidad`. La nota es una fila aparte (`conformidad_salidas`): la salida del kardex no cambia. Una abierta por salida; «llegó incompleto» pide cuánto llegó, más de 0 y menos de lo que salió; la nota no se corrige ni se borra. Le avisa a Almacén (`almacen.recibir`). Quien pidió ve en la tarjeta del RQ cada salida del insumo con cuánto, cuándo, quién la recibió y su foto (`salidas_de_requerimientos`, sin precio; la foto por `foto_de_salida_de_requerimiento` y la política de Storage `leer_foto_de_salida_de_requerimiento`, con `puede_ver_requerimientos()`; desde la `20261126996500`, quien lee solo los RQ de su área con `requerimientos.area` recibe solo las salidas y la foto de esos). Check 473 y `herramientas/banco/probar-conformidad-de-la-entrega.mjs` |
| Cerrar la nota de una salida, escribiendo qué hizo Almacén | `almacen.despachar`: Almacén | `atender_conformidad_salida` (migración `20261126521000`): queda quién y cuándo, lo respondido no se cambia y a quien la anotó le llega el aviso. Las abiertas se ven arriba de «Atención de requerimiento» con los días que esperan. La tabla se lee con `almacen.ver` o con la lectura del RQ (todos, o los de su área con `requerimientos.area`, desde la `20261126996000`) y no tiene políticas de escritura. Check 473 |
| Marcar que se está comprando un RQ con faltantes | `compras.crear` y, por el tipo del RQ, Logística (el de operación) o la administradora (`requerimientos.administracion`, el de Administración) | `rq_marcar_en_atencion` con `rq_exigir`; solo desde SIN_STOCK |
| Generar la OC desde el RQ (`/requerimientos/atencion`, botón «Generar OC»): elegir qué insumos cubre; la OC lleva el código interno y el motivo del RQ y sigue el circuito de la directa. Solo se ofrecen los insumos que Almacén no tenía completos; los que tenía completos la base los rechaza | `compras.crear` y, como el paso anterior, Logística para el RQ de operación y la administradora para el de Administración | `emitir_compra_de_requerimientos` (la de un solo RQ, `emitir_compra_del_requerimiento`, está cerrada a las cuentas desde la migración `20270125100000`, check 664); solo desde SIN_STOCK o EN_ATENCION, o desde POR_ATENDER cuando Almacén pasó sus días y Logística da el motivo (regla 17); pasa el RQ a EN_ATENCION con `rq_marcar_en_atencion`. Cada insumo guarda su OC (`requerimiento_lineas.orden_compra_id`); una OC rechazada por Gerencia libera el insumo. Órdenes de compra dice qué RQ atiende cada OC (migraciones `20261013120000` y `20261016700000`, checks 332 y 383, `herramientas/banco/probar-oc-del-rq.mjs`) |
| Cargar el conteo inicial del almacén (formato en Excel desde el kardex) | `almacen.recibir`: Almacén. Sin saldo entra como saldo inicial con su precio; con saldo, como ajuste. Cargar el mismo archivo otra vez no duplica | `registrar_ingreso_almacen` y `registrar_conteo_almacen`, los mismos de siempre |
| Confirmar la unidad de un material que la tiene por confirmar (`/almacen/kardex`: «Registrar ingreso», «Conteo físico», el conteo inicial y la planilla) | `almacen.recibir`: Almacén, al ingresarlo o al contarlo. Contar 0 no la confirma. Tampoco la cambia si un RQ o una OC abiertos lo piden en la que figura. Si está en la lista de una unidad en trabajo, sí, y Diseño recibe un aviso para revisar la cantidad. Diseño (`diseno.planos`) la confirma en `/materiales` si no hay saldo, y la cambia si tampoco hay movimientos ni pedidos en ella. Logística no la confirma, pero al comprar lo que pide un RQ sin que Almacén lo haya revisado (regla 17), el material toma la unidad en que se pidió, si nada lo ata a la otra; Almacén la confirma al recibirlo (disparador `trg_rq_linea_unidad_al_comprar`, migración `20270117100000`, check 663). `/almacen/inventario` la muestra y lleva al conteo | `registrar_ingreso_con_unidad`, `registrar_conteo_con_unidad` (migración `20270106100000`). `rq_revisar_stock` sigue la misma regla (`lo_que_ata_la_unidad`). Lo contado en una unidad no pasa a otra: primero un conteo de 0 |
| Retirar un material del catálogo o cambiarle la unidad (`/materiales`) | `diseno.planos`: Diseño. La base no deja, a nadie, si el material tiene saldo o está en un RQ o una OC abiertos; tampoco retirarlo con un préstamo entre códigos por reponer, ni cambiarle la unidad si tiene movimientos. Volver a ponerlo en uso sigue libre | disparador `trg_material_en_uso` (migración `20270106100000`). Una OC abierta cuenta en la unidad del material, aunque el RQ que atiende lo haya pedido en otra (`20270117100000`) |
| Devolver al almacén lo que sobró de una salida («Registrar ingreso» › «Devolución de una entrega») | `almacen.recibir`: Almacén. Elige la entrega entre todas las del material que no volvieron enteras, también las de un código que se unió a él, si se cuenta en la misma unidad | `entregas_para_devolver`, `registrar_ingreso_almacen` (migración `20270106110000`) |
| Fijar el stock mínimo de un material | `almacen.recibir` | `fijar_stock_minimo`. Al cruzar el mínimo avisa una vez a quien tiene `almacen.recibir` o `compras.crear`; a Logística el aviso la lleva a Compras, a Almacén al kardex |

## La OC directa de las áreas administrativas

Desde la migración `20261204420000` (reunión con las áreas del 2026-12-04;
StudioGRCI aprobó el plan con sus recomendaciones) Administración, Recursos
Humanos y Contabilidad emiten la OC directa de su área con
`compras.directa_area`, en «Mis órdenes de compra» (`/compras/mi-area`).
Tesorería no la tiene: paga lo que se compra, y comprar y pagar no van en la
misma mano.
El administrador tampoco: no es de ningún área y la base no le da esa lista; si
abre el enlace, va a «Órdenes de compra» (`/compras/ordenes?de=oficina`).

| Paso | Quién | Cómo |
| --- | --- | --- |
| Emitir | El área (`compras.directa_area`) | `emitir_compra_del_area`: la misma OC directa de Logística (padrón, catálogo, número OC-…-MW), siempre por aprobar. El área la pone la base con la cuenta que la emite (`area_que_compra`: la de la cuenta o, sin ella, la de su puesto) y no cambia. Código interno OFICINA, o el de la unidad. |
| Aprobar o rechazar | Gerencia | Como toda OC directa. Al aprobarla le llega el aviso a Tesorería (`trg_compra_del_area_aprobada`); el rechazo y la anulación le llegan al área, a su pantalla. |
| Pagar | Tesorería | En Cuentas por pagar, como cualquier OC: la boleta, directo; la factura, cuando Contabilidad la registra. Sin otro visto. |
| Adjuntar el comprobante | El área | Solo el área adjunta a su OC (`comprobar_archivo_compra`): Logística no. |
| «Recibido» | El área | `recibir_compra_del_area`, una vez, con la OC aprobada: no va al conductor ni al almacén ni al kardex. Recibida, queda cerrada: no se anula, no se corrige y no vuelve a Gerencia. |

Cada área ve solo las suyas en «Mis órdenes de compra» y por la tabla
(`es_compra_de_mi_area` en las políticas de la OC, sus líneas, sus documentos y
sus PDF). Logística la consulta y no la corrige (`corregir_orden_compra`). Lo
que Gerencia aprobó (proveedor, moneda, pago, comprobante, código) ya no cambia
para nadie: si hay un error, Gerencia la anula y el área emite otra. Comprobado
con los roles reales en el check 548 y en el banco local
(`herramientas/banco/probar-oc-directa-del-area.mjs`).

Desde la migración `20261204800000` (StudioGRCI, 2026-12-04: «aún faltan
cosas, todas»), cada puesto ve solo lo suyo también fuera de «Mis órdenes de
compra»:

- La OC de un área (con sus líneas, documentos, pagos, devoluciones y
  correcciones) la ven el área misma, Gerencia, Contabilidad, Tesorería
  (`adquisiciones.ver`, `tesoreria.ver_documentos`, `tesoreria.registrar_pagos`)
  y Logística (`compras.crear` sin `compras.directa_area`):
  `ve_las_compras_de_las_areas` y `puede_ver_compra_por_su_area` en las
  políticas, y en las listas que corren como su dueño (`ordenes_compra_listado`,
  `plazos_de_compras` y con él el recorrido, `compras_para_aprobar`,
  `documentos_por_aprobar`, `documentos_compra_tesoreria`). Administración ya no
  ve las de RR. HH. ni las de Contabilidad, aunque tenga `compras.ver`; ni
  Almacén, Requerimientos, Costos y Materiales ni Supervisión general, que
  tampoco las reciben. El puesto antiguo Costos (`tesoreria.ver_documentos`) sí
  las ve, como ve los documentos de Tesorería.
- Almacén no la espera: no sale en su Control de compras
  (`control_de_compras_almacen`) y no le anota factura ni guía
  (`anotar_documentos_recibidos`).
- Logística la consulta: tampoco le fija la condición de pago ni la moneda
  mientras espera a Gerencia (`fijar_condicion_pago_compra`).
- En el costeo de cada código (Códigos internos de Administración, Gasto por
  código de Requerimientos), la lista de compras trae solo las OC que la cuenta
  puede ver (`codigo_interno_compras`, `compras_del_area_del_codigo`); el costo
  las suma todas.
- **Suma al costo de su código desde que Gerencia la aprueba** (migración
  `20270123100000`, pedida por StudioGRCI el 2026-12-23: «Sí, al aprobarla
  Gerencia»): no pasa por el almacén y antes no entraba en ningún momento. Con
  factura, sin IGV; con boleta, entera; menos lo que devuelve el proveedor; la
  anulada deja de sumar. Es la línea `COMPRAS_AREA` del costeo
  (`codigo_interno_lineas_compra_area`, revocada a la gente). Nadie gana ni
  pierde un permiso: quien ve el costo del código (`codigos_internos.ver`:
  Gerencia y Administración) ve ahora el monto y qué área compró, y el
  proveedor, el motivo y el número solo si puede ver esa OC
  (`puede_ver_compra_por_su_area`): Administración los ve de las suyas, no de
  las de RR. HH. ni Contabilidad. La línea `COMPRAS`, que lista todas las OC del
  código sin sumarlas, tapa lo mismo: de la ajena dice «Compra de Recursos
  Humanos» y el monto. Requerimientos, en su gasto por código
  (`codigo_interno_gasto`, `codigos_internos_gasto`), no recibe ni la línea ni
  la cuenta de las que no puede ver. El descuento del proveedor y el IGV de la
  boleta de una parte van con la compra del área, con la misma máscara, no en
  «Materiales».
- **Gerencia ve a qué código se carga antes de aprobarla** («… · Oficina de
  Recursos Humanos: la recibe el área»), y si el área le cambia el código mientras la mira, la
  aprobación no entra y dice de cuál a cuál pasó
  (`que_cambio_en_la_compra`, migración `20270110130000`). Si el costeo de ese
  código ya está cerrado, la tarjeta también lo dice.
- **El código de la OC ya recibida no lo cambia nadie**, tampoco Gerencia ni el
  administrador: aprobada, se anula y se emite otra; pagada, antes Tesorería
  anula el pago; recibida, no se anula. El candado es de antes, pero desde la
  `20270123100000` ese código mueve el costo de la unidad.
- Queda una puerta abierta: Supervisión general (`auditoria.ver`) lee la fila
  de la OC en la auditoría, como la de cualquier tabla auditada.
- El aviso del pago de la OC de un área le llega a quien la emitió y lo lleva
  a su fila (`/compras/mi-area#oc-…`), no a Logística. El de una OC de
  Logística lleva a su fila en Órdenes de compra (`/compras/ordenes#oc-…`).
- Gerencia lee «Directa de Recursos Humanos» (o de su área) en el aviso de la
  OC por aprobar, y Tesorería, qué área anexó la factura.
- Los mensajes de la base que decían «Logística anexó…» dicen el área, y los
  del motivo y del código interno hablan de OFICINA.
- La moneda de una OC que Gerencia aprobó ya no cambia, para ninguna OC
  (`trg_moneda_de_la_compra_aprobada`): `fijar_condicion_pago_compra` la pasaba
  de soles a dólares sin volver a Gerencia.
- La que todavía no se aprobó sí puede cambiar de moneda, y al hacerlo vuelve a
  calcular su monto en soles: si llega al monto que pide aprobación, espera a
  Gerencia (migración `20270110120000`). La rechazada no cambia ni su pago ni su
  moneda. Cuando Contabilidad o Administración registran el tipo de cambio del
  día en que se emitió la OC en dólares, o el de uno de los nueve anteriores, la
  base completa su monto en soles si estaba vacío; si corrigen uno mal escrito,
  recalcula las que lo usaron. Es solo la cifra: no cambia la aprobación, y no le
  da a Administración permiso sobre las OC de Logística.
- Quien emite la OC de su área sin `proveedores.editar` (RR. HH.,
  Administración) no registra proveedores: la ventana le dice que se lo pida a
  Logística o a Contabilidad.

Comprobado con los roles reales en el check 550 y en el banco local (la
sección 8 de `probar-oc-directa-del-area.mjs`).

## El pedido de las áreas pasa por Requerimientos

Decisión de DKS del 2026-12-01 (migración `20261201100000`): todo RQ de
operación que no registra Requerimientos le llega primero a Requerimientos
como un **pedido**, y recién cuando lo valida sigue el circuito de siempre
(Almacén revisa el stock, Logística compra lo que falta). El RQ de
Administración (RQA) no cambia.

| Puesto | Permiso | Qué hace |
| --- | --- | --- |
| Supervisión de área, Mantenimiento, colaborador de Diseño | `requerimientos.area` o `requerimientos.emitir` sin `requerimientos.validar` | Registra el RQ como siempre, con su número; nace en el estado `PEDIDO` («En Requerimientos» en su tarjeta, con el paso «Validación» primero). Lo decide la base al registrarlo (`fn_rq_pedido_pasa_por_requerimientos`), por cualquier puerta. Lo corrige o lo anula mientras es pedido, como antes; le llega el aviso cuando Requerimientos lo valida, lo corrige o lo rechaza, con el motivo. El colaborador de Diseño no corrige ni anula (migración `20261207510000`), y su pedido llega con el área Diseño: al validarlo, Requerimientos elige el área de planta que lo necesita (no lo deja en Diseño), escribe para qué es y, si la sabe, la fecha (`completar_y_validar_pedido`, migración `20261209100000`). |
| Requerimientos | `requerimientos.validar` (solo este puesto) | Ve los pedidos en `/requerimientos?ver=validar` (el pendiente «pedidos de las áreas esperan que los valides» y la cifra del inicio llevan ahí). **Valida** con una nota opcional (`validar_requerimiento`: pasa a `POR_ATENDER`, guarda quién, cuándo y la nota, y les avisa a Almacén y a quien lo pidió), **corrige** antes los insumos, las cantidades y el material con su justificante (`corregir_requerimiento`), o lo **rechaza** con su motivo (`anular_requerimiento`: queda anulado como evidencia, nunca se borra). El RQ que registra él mismo sigue directo a Almacén. |
| Almacén y Logística | — | No ven el pedido en su bandeja de atención ni en la salida del kardex, y la base no deja revisarlo, comprarlo ni sacar nada por él (`rq_revisar_stock`, `marcar_en_atencion`, `fn_salida_espera_la_validacion`). Lo que les avisaría mientras es pedido le llega a Requerimientos (`fn_rq_avisar`). Lo ven en `/requerimientos` con su insignia, como cualquier RQ. |
| ADMIN | `es_admin()` | Registra directo a Almacén y puede validar; no cuenta como prueba de ningún puesto. |

Quién lo validó y cuándo no cambian después (`ck_rq_validacion` y el
disparador). Un RQ no vuelve a ser pedido. Comprobado con cada puesto en la
base local (check 520, y los checks 456, 480, 497, 503 y 504 con la validación
en su camino).

## Los dos requerimientos y la revisión por insumo

Migración `20261015162000_dos_requerimientos_y_atencion_por_insumo`, comprobada
con los roles reales en la base local (check 349) y en producción con las cuentas reales, dentro de un bloque que se deshace (2026-10-15).

| Qué | Quién | Cómo lo exige la base |
| --- | --- | --- |
| Registrar y anular el **requerimiento de operación** (`RQ-0001-2026`…) | `requerimientos.emitir`: Requerimientos. Solo para Maestranza, Producción, Acabados, Almacén y, desde la `20261126996000`, Mantenimiento | `emitir_requerimiento(…, p_tipo => 'OPERACION', …)`; el área tiene que tener `areas.requerimiento = 'OPERACION'` |
| Registrar el **requerimiento de operación de su propia área**, por unidad (`/requerimientos/unidades`), y corregir o anular solo los que registró | `requerimientos.area`: los tres supervisores (Maestranza, Producción, Acabados), desde la migración `20261120300000` (DKS, 20/11/2026) | `rq_exigir_del_area(tipo, paso, area_id, creado_por)` dentro de `emitir_requerimiento`, `corregir_requerimiento` y `anular_requerimiento`: solo OPERACION, solo el área de su cuenta y, al corregir o anular, solo los suyos. La subida del justificante (`justificantes_subir`) también lo acepta. Check 456 y `probar-rq-por-unidad.mjs` |
| Registrar y anular el **requerimiento de Administración** (`RQA-0001-2026`…), lo de oficina | `requerimientos.administracion`: la administradora (cuenta del puesto ADMINISTRACION). Para RR. HH., Logística, Diseño, Ingeniería, Gerencia, Servicios de apoyo, Ventas, Administración, Contabilidad y Tesorería | El mismo `emitir_requerimiento` con `p_tipo => 'ADMINISTRACION'`; serie propia `RQA`. Desde la migración `20261017401000` se carga a un código o a **todos los activos** (código `TODOS LOS ACTIVOS`, que el disparador `fn_requerimientos_todos_los_activos` solo deja en el de Administración): lo que sale del almacén con él se reparte en partes iguales entre los códigos que trabajaron el mes de la salida (horas del reporte diario o del tareo, o una salida del almacén), cada uno con su parte de la cantidad a su precio; PLANTA y OFICINA no reciben. Si ese mes no trabajó ninguno, la salida queda en TODOS LOS ACTIVOS y se reparte sola cuando alguno trabaje. Su OC se muestra en TODOS LOS ACTIVOS, sin sumar al costo de nadie. Almacén no puede escribir TODOS LOS ACTIVOS a mano en una salida general: solo sale así de la línea de un RQA cargado a todos. Los gastos del mes se reparten como antes; TODOS LOS ACTIVOS no recibe de ellos ni se cierra (check 398) |
| Revisar el stock de los dos | Almacén, igual para los dos | `rq_revisar_stock` (ver la tabla de compras) |
| Corregir un RQ «Listo en almacén» | Quien lo registra, con su justificante (`corregir_requerimiento` con `rq_exigir_del_area(tipo, 'CORREGIR', área, quien lo registró)`: el supervisor, solo los suyos) | Desde la migración `20261020196000` la cantidad solo baja: lo listo ya está separado y lo de más no lo separó nadie. Para pedir más se registra otro RQ, y lo listo se entrega sin esperar (check 416) |
| Hacer la OC de lo que falta | El de operación, Logística; el de Administración, la administradora, que para eso tiene `compras.crear`, `compras.ver` y `proveedores.ver`. Un proveedor nuevo lo registra Logística | `rq_exigir(tipo, 'COMPRAR')` dentro de `rq_marcar_en_atencion` y `emitir_compra_de_requerimientos`. Logística no compra lo de Administración y la administradora no compra lo de operación |
| Ver los requerimientos | Quien los ve hasta ahora y la administradora | `puede_ver_requerimientos()` suma `requerimientos.administracion` |
| Ver los requerimientos **solo de su área** | `requerimientos.area` sin ningún otro permiso de RQ: hoy, Mantenimiento | Desde la `20261126996000` las políticas de lectura (`requerimientos`, sus insumos, sus sustentos, sus correcciones y las notas de sus salidas) piden `puede_ver_todos_los_requerimientos()` —la lista de siempre sin `requerimientos.area`— o que el RQ sea del área de la cuenta (`area_de_mis_requerimientos()`). El supervisor de área no cambia: lee todos por `requerimientos.ver` |
| Ver cuánto se entregó ya de cada insumo y cuánto llegó de su compra (la barra de cada insumo en `/requerimientos`) | Quien ve los requerimientos, aunque no lea el kardex (Supervisión) | `entregado_de_requerimientos(ids)`, migración `20261020191000`: solo cantidades, la entregada de cada línea (salidas menos sus devoluciones) y la que entró al kardex por la línea de su OC (repartida en el orden de los RQ cuando la línea junta varios), sin precio, proveedor ni quién recibió (check 420, corrido el 2026-10-20 en la base local con el rol real) |
| Elegir el código interno de una lista, con su unidad (requerimiento, caja diaria, costeo de horas, observaciones de RR. HH., OC directa, OC desde los materiales de una OT, orden de servicio, subcontrato, salida del almacén sin RQ; el reporte diario la toma cuando entre su rediseño) | `requerimientos.emitir`, `requerimientos.administracion`, `tesoreria.caja`, `rrhh.personal`, `reporte_diario.registrar`, `compras.crear`, `subcontratos.gestionar`, desde la `20261204420000` `compras.directa_area` (la OC de Administración, RR. HH. y Contabilidad) y, desde la migración `20261021131000`, `almacen.despachar` (Almacén, en la salida del kardex sin RQ): los que piden esos formularios. El check 420 prueba cada uno solo con su rol real (corrido el 2026-10-21 en la base local). La portería no: no registra nada con código interno | `codigos_internos_para_elegir()`, migración `20261020190000`: el código, la placa y marca de su unidad, si Gerencia cerró su costeo (sin montos) y si es de una unidad del padrón. Muestra la placa y la marca a quien no lee Unidades ni la portería, a propósito: es lo que se busca. El de costeo cerrado no se ofrece; escrito, el campo avisa. Lo que no está en la lista no se envía sin confirmar «usa … como código nuevo», y la variante casi igual (O y cero, guion y barra) se avisa diciendo cuál es la del padrón (check 420, corrido el 2026-10-20 en la base local con el rol real) |

Con `compras.ver` la administradora ve las OC directas (las de sus RQA y las de
Logística) y la bandeja de aprobación en lectura; con `compras.crear` también le
llegan los avisos de compra. Las OC del circuito de requerimientos de material
(con `requerimiento_id`) no las ve, porque no tiene `requerimientos.ver` ni
`adquisiciones.ver`: la lista de OC, la bandeja de aprobación, los plazos y el
recorrido dicen lo mismo que la política de la tabla (migraciones
`20261203600000` y `20261203610000`, `puede_ver_compra`, check 544). Quien
aprueba (`es_aprobador_compras`) ve en la bandeja todo lo que espera su visto.

## Los cuatro almacenes y la salida por requerimiento

Migración `20261013140000_cuatro_almacenes_y_salida_por_requerimiento`.
Comprobada con los roles reales en la base local (check 331) y en el banco
local con la cuenta de Almacén el 2026-10-13. **Falta aplicarla y comprobarla
en producción.**

Cada categoría de material pertenece a uno de cuatro almacenes
(`categorias_material.almacen`: `CONSUMIBLES`, `ACCESORIOS`, `MATERIA_PRIMA`,
`EPP`; una subcategoría hereda el de su padre y «Por clasificar» queda sin
almacén). El kardex los muestra como tablero y se filtra con `?almacen=`; desde
el 2026-10-15 no tienen entrada propia en el menú: se abren desde ese tablero.

| Qué | Quién | Cómo lo exige la base |
| --- | --- | --- |
| Registrar una salida, con o sin requerimiento | `almacen.despachar`: Almacén | `registrar_salida_material` (la antigua `registrar_salida_almacen` la llama sin RQ). Con una línea de RQ, la cantidad no puede pasar de lo que falta entregar, el material tiene que ser del almacén de la categoría pedida y el destino lo pone el código interno del RQ (salvo `PLANTA`). Desde la migración `20261020196000` el código se guarda con los espacios juntados y puede tener de 2 a 60 caracteres, como el del RQ; lo que llegó de la compra del insumo sale para él aunque sea de otra categoría de almacén; dos salidas a la vez del mismo insumo se esperan una a la otra, y la pantalla propone el material que entró de la compra del insumo (`v_rq_lineas_para_salida.material_comprado`, que puede ser otra marca) antes que el pedido. Sin RQ, el código de la unidad se elige de la misma lista que el RQ, buscándolo por el código, la placa o la marca (`codigos_internos_para_elegir`, migración `20261021131000`; `herramientas/banco/probar-circuito-rq.mjs`). |
| Sacar un consumible | `almacen.despachar` | Igual que siempre: unidad, quién recibe y foto. Un material sin almacén sale así. |
| Sacar un accesorio | `almacen.despachar` | Solo para una unidad con código interno. Lo que entró marcado para una unidad (`movimientos_materiales.codigo_interno` en el ingreso) no sale para otra: «De este accesorio hay N libre para la unidad X». Desde la migración `20261020196000` lo devuelto vuelve a ser de la unidad de su salida, igual que en «Stock en almacén», y lo que entró como `PLANTA` no se aparta para nadie. |
| Sacar materia prima o EPP | `almacen.despachar` | La salida se registra y queda **abierta** (`formato_pendiente` en `v_kardex_almacen`) hasta cerrarla. |
| Cerrar la salida con el formato firmado | `almacen.despachar` | `cerrar_salida_con_formato`: el escaneo o la foto (PDF, JPG, PNG o WebP, hasta 10 MB) va en `evidencias-almacen` como `<uid>/<id>-formato.<ext>`, del mismo dueño que lo carga. El formato imprimible está en `/almacen/movimientos/<id>/formato` y el firmado se ve en `/almacen/movimientos/<id>/formato-firmado`. |
| Ver qué piden los RQ y qué falta entregar (`v_rq_lineas_para_salida`) | `requerimientos.ver` (Almacén y Supervisión, además de quien ya lo tenía) o `compras.crear` | La vista corre como quien la consulta (`security_invoker`) y respeta las políticas de `requerimientos`. Supervisión ve, pero no saca ni cierra nada: no tiene `almacen.despachar`. |

## El RQ con el metrado de Diseño, la salida de lo pedido y la reposición

Las mejoras que Almacén pidió el 2026-11-20 (PDF «Mejoras en el proceso de
requerimientos y control de almacén»). Migraciones `20261120400000`,
`20261120410000` y `20261120420000`; check 457 con los roles reales.

**Desde la migración `20261203400000` (2026-12-03) el visto a lo que se pasa del
metrado lo da el puesto Requerimientos, y Diseño solo consulta.** Observación
del puesto de Diseño (2026-12-02): «le corresponde a Requerimientos asumir la
responsabilidad de la cantidad de material que solicita»; DKS lo decidió el
2026-12-03. `requerimientos.autorizar_metrado` pasó de `DISENO` y
`DISENO_LIDER` a `REQUERIMIENTOS`; Diseño recibió `requerimientos.ver_metrado`,
la consulta que ya tenía Gerencia. Lo demás del circuito no cambió: qué se mide
y que sin el visto Almacén no revisa, Logística no compra y nada sale del
almacén. **El sustento del pedido de un área lo escribe quien lo pidió, no
quien lo autoriza:** si el RQ lo registró otro y es un pedido (está en `PEDIDO`
o ya se validó), `sustentar_insumos` rechaza a quien tiene
`requerimientos.autorizar_metrado` (el administrador no cambia), y la pantalla
no se lo pide. Si el RQ lo registró el propio puesto de Requerimientos, el
sustento y el visto son del mismo puesto, en dos pasos: queda escrito por qué
se pasa y quién lo autorizó. Un RQ de supervisor de antes de la validación
(PR #320, sin `validado_en`) lo puede sustentar Requerimientos, como antes. El
aviso «Por autorizar» no se le manda a quien escribió el sustento. En la base y en el código el paso se sigue llamando
`VISTO_DISENO` y la columna `visto_diseno`: son nombres internos, no se muestran.

| Qué | Quién | Cómo lo exige la base |
| --- | --- | --- |
| Ver si cada insumo de un RQ entra en el metrado de Diseño de su código (`/requerimientos`, `/requerimientos/atencion`) | Quien ve los requerimientos (Diseño entre ellos, con `requerimientos.ver`) | `metrado_de_requerimientos` con `puede_ver_requerimientos()` o `requerimientos.autorizar_metrado` (desde la `20261126996500`, a quien lee solo los RQ de su área con `requerimientos.area` le da solo los de esos). Se mide la materia prima y los accesorios de un RQ de unidad, y solo si Diseño ya cargó la lista de materiales del código (lo pedido antes de su primer material no se mide); consumibles, EPP, PLANTA y los RQ de antes de la regla no se miden |
| Escribir por qué un insumo se pasa del metrado | Quien registró el RQ: `requerimientos.emitir` o `requerimientos.administracion` según el tipo; el supervisor con `requerimientos.area` y el colaborador de Diseño, solo los que registraron ellos | `sustentar_insumos` → `rq_exigir_del_area` (el mismo permiso que corregir). Desde la `20261203400000`, además, rechaza a quien tiene `requerimientos.autorizar_metrado` en el pedido de un área que registró otro (`PEDIDO` o ya validado); el administrador no cambia. Check 457 |
| Autorizar, o no, lo que se pasa del metrado (`/requerimientos/metrado`) | Requerimientos (`REQUERIMIENTOS`), desde la `20261203400000`: `requerimientos.autorizar_metrado`. Hasta entonces, Diseño | `autorizar_insumos` con `requerimientos.autorizar_metrado`. No autorizar pide nota de 10 caracteres. Check 457: Diseño ya no autoriza ni rechaza, ni por la función ni escribiendo en la tabla |
| Consultar lo que espera ese visto, sin autorizar (`/requerimientos/metrado`, sin casillas ni botones) | Diseño (`DISENO`, `DISENO_LIDER`, desde la `20261203400000`) y Gerencia (desde la `20261126310000`): `requerimientos.ver_metrado` | `requerimientos_por_autorizar` con `requerimientos.autorizar_metrado` o `requerimientos.ver_metrado`; los sustentos se leen con `requerimientos.ver` |
| Revisar el stock, comprar o sacar un insumo que se pasa del metrado sin el visto | Nadie, ni el administrador | Disparadores `fn_rq_metrado_al_revisar` y `fn_rq_linea_metrado_al_comprar`, y la salida del kardex |
| Sacar del almacén materia prima o un accesorio | `almacen.despachar`, y solo con el RQ que la pide y hasta lo que pidió | `fn_salida_es_lo_que_pidio_el_rq`. El consumible y el EPP siguen saliendo por código, sin RQ |
| Ver la reposición de stock (`/almacen/reposicion`) | Almacén (`almacen.ver`) y Logística (`almacen.stock`, que la migración `20261120420000` le dio al `COMPRADOR`) | `reposicion_de_stock`. «En camino» es lo de las OC aprobadas o que no necesitan aprobación, con lo devuelto que el proveedor todavía debe reponer (migración `20270105100000`); lo de las OC que esperan a Gerencia va aparte, y las dos cuentan para no comprar dos veces |
| Fijar el stock mínimo y la compra por mayor de un material | `almacen.recibir` | `fijar_stock_de_seguridad` |
| Ver, al aprobar una OC, cuánto hay y cuánto ya viene en otras | Quien aprueba compras | `stock_al_aprobar_compras`, con el mismo reparto entre OC aprobadas y por aprobar |

## Stock en almacén: lo libre y lo de cada código

Migración `20261020195000_el_stock_libre_y_lo_separado_para_cada_codigo` (DKS,
2026-10-20).

`/almacen/stock` dice, de cada material con kardex, cuánto hay, cuánto de eso ya
es de un código interno y cuánto queda **libre** para un pedido nuevo
(`stock_libre_en_almacen`, sin precios ni movimientos). Es de un código lo que
Almacén separó al revisar un RQ abierto y todavía no entregó (todo, si el RQ
está «Listo en almacén»), lo que llegó al kardex de la compra de ese RQ (si una
línea de OC junta insumos de varios RQ, lo que llega se reparte en el orden en
que se pidieron) y los accesorios que entraron para una unidad. Lo que llegó de
la compra cuenta en el material comprado, que puede no ser el pedido (otra
marca). Lo entregado, menos lo devuelto, deja de estar separado, sea del
material que sea: una línea nunca tiene separado más de lo que le falta
entregar. Un RQ anulado o sin revisar no separa nada. Si lo separado pasa lo que hay en el kardex, lo
libre es cero y la pantalla avisa «Se separó N más de lo que hay». En el
teléfono, lo separado va debajo del material.

| Puesto | Permiso | Dónde lo ve |
| --- | --- | --- |
| Supervisión de área y jefe de Producción | `almacen.stock` (desde la `20261016950000`) | En «Supervisión». |
| Requerimientos | `almacen.stock` (nuevo) | En «Consultas» y en la pestaña «Stock» del teléfono; vuelve a sus requerimientos desde las migas. No abre el kardex. |
| Administración | `almacen.stock` (nuevo) | En «Requerimiento de Administración», después de Órdenes de compra. No abre el kardex. |
| Almacén, Gerencia, Contabilidad, Costos y Materiales, Supervisión general | `almacen.ver` | Almacén, en su menú junto al kardex. |

`almacen.stock` lo recibe todo rol con `requerimientos.emitir` o
`requerimientos.administracion`. Los números de RQ que separaron cada cosa solo
salen a quien puede ver los requerimientos (`puede_ver_requerimientos`); los
demás ven lo separado por código, sin el número.

Al **revisar el stock** de un RQ (`/requerimientos/atencion`, «Revisar stock»,
`almacen.recibir`), Almacén ve junto a cada insumo lo que dice el sistema: «En
el sistema hay 20 UND: 16 libres · 4 separados para otros códigos (MW-0123: 4)».
Lo que ya es del mismo código del RQ va en su propia línea, con el RQ que lo
separó: puede ser un pedido repetido, o el accesorio que entró para esa unidad.
«Tienes» lo sigue anotando Almacén con lo que cuenta; el sistema no lo llena,
pero si anota más de lo que el sistema tiene para ese RQ (lo libre y lo de su
código), avisa. Lo que separa para ese RQ deja de estar libre para el
siguiente. En la misma ventana, el material nuevo que Almacén asocia a uno del
catálogo dice el stock del elegido y queda con ese material: hasta el
2026-10-20 la acción lo perdía en silencio y la base daba de alta uno
provisional.

La misma migración corrige lo entregado de cada insumo en la salida por RQ del
kardex (`v_rq_lineas_para_salida`): contaba cada salida una vez por cada
devolución (4 que salieron y dos devoluciones de 1 daban 6 entregados) y
`registrar_salida_material` no dejaba entregar lo que de verdad faltaba. Ahora
es cada salida menos lo que de ella volvió.

Comprobado con los roles reales en el banco local el 2026-10-20 (checks 395 y
414, y `herramientas/banco/probar-stock-libre.mjs`).

## Diseño por código interno: planos, materiales y etapas

Migración `20261015200000_diseno_trabaja_por_codigo_interno`, comprobada con
los roles reales en local (check 360). Sin módulo de OT, Diseño carga por el
código interno de la unidad lo que cargaba en la orden. Las tablas solo se
leen; todo se escribe por funciones que exigen el mismo permiso que la pantalla.

| Quién | Permiso | Qué ve o hace |
| --- | --- | --- |
| Diseño (`DISENO`, `DISENO_LIDER`) | `diseno.codigos` | En `/diseno/planos`, `/diseno/materiales` y `/diseno/etapas`, y en cada código (`/diseno/codigo?codigo=…`): la lista va con la OT y el cliente de cada unidad, como en «Unidades en taller», en el orden en que entraron las OT; arriba ve la OT que Administración cargó con su código interno, sobre la cotización que Gerencia aprobó, con su PDF (`ordenes_de_codigo_interno`, migraciones `20261016900000` y `20261027200000`; el PDF lo abre con `puede_ver_pdf_ot`), y le llega el aviso con el enlace al código; carga cada plano en PDF con el área de producción a la que va (Maestranza, Producción o Acabados), le sube revisiones diciendo qué cambió y lo anula con motivo (no se borra); arma la lista de materiales del catálogo con su cantidad y el plano del que sale, y la compara con lo comprado por OC y lo salido del almacén para el código; desde la migración `20261201300000` (StudioGRCI, 2026-12-01) ya no arma ni marca las etapas: solo las consulta (las reparte Recursos Humanos y las marca el supervisor de cada área; respuesta de la empresa: «Nada, solo consulta»). Desde la migración `20261106100000`: adjunta junto a la OT la ficha técnica de la unidad (PDF, JPG o PNG; fila `FICHA_VEHICULO` en `ot_adjuntos`, ruta `ot/{orden}/ficha-{uuid}.{ext}`) y la quita si la subió él; desde la migración `20261203200000` (observación de Diseño, 2026-12-02) la ficha va en dos partes, cada archivo con la suya (`ot_adjuntos.parte`): **medidas generales** (largo, ancho y alto) y **vistas** (frontal, lateral, posterior y superior), para hacer los logos y los trámites; «Lo que Diseño entrega» la da por entregada solo con las dos, y «Ficha técnica de la unidad» dice cuál falta (check `541`); en `/diseno/dxf` sube los DXF del corte en plasma, los .dxf sueltos (varios a la vez) o comprimidos en .zip, .rar o .7z, hasta 50 MB cada uno (tabla `codigo_dxf`, bucket privado `dxf-codigo`, `registrar_dxf_codigo`; los de un mismo envío llevan un solo aviso, migración 20261120210000) y quita uno con `quitar_dxf_codigo` o un envío entero con «Quitar los N» (`quitar_dxf_envio`) (no se borran); los ven solo Diseño, Gerencia en consulta (`diseno.ver_dxf`) y el supervisor de Maestranza; Producción ya no los ve (`puede_ver_dxf`, migración `20261202100000`). El colaborador de Diseño no carga. Desde la migración `20261125310000` ve junto a cada etapa quién del personal la lleva («La lleva: …», `responsables_de_etapas`, sin DNI), sin asignarla: la asigna RR. HH. Desde la migración `20261126930000`, en Planos y en Archivos DXF ve quién de Diseño subió cada versión (por su puesto) y si el supervisor de Maestranza y el de Producción ya leyeron su aviso de cada plano, y el de Maestranza el de cada DXF (`quien_subio_y_quien_leyo`, solo lectura: no lee los avisos ni las cuentas, solo cuántos lo recibieron y lo leyeron, y cuándo). El colaborador de Diseño y los supervisores no lo ven. |
| Supervisor de área (`SUPERVISOR`), jefe de producción | `codigos_internos.area`, `subcontratos.area` | En `/planos` ve los planos que van a su área (la política filtra con `puede_hoja_de_area`; el jefe de producción, con `produccion.cualquier_area`, los de todas), abre el PDF y marca «Recibido» la revisión vigente; marca cuándo empezó y terminó cada etapa de su área. Desde la migración `20261106100000` agrega subetapas debajo de una etapa de su área y etapas propias de su área, posteriores o en paralelo (`guardar_etapa_de_area`, `de_area = true`), y las ordena entre las de su área, las corrige o las quita; las etapas que puso Diseño no las toca. Desde la migración `20261201300000` ya no agrega etapas de arriba: las reparte Recursos Humanos y a él le llega el aviso de la etapa nueva y de cada cambio de fecha; las parte en subetapas y las marca. Desde la migración `20261204200000` (DKS, 2026-12-04) esas subetapas son el **cronograma de actividades** de su área: cada actividad con sus dos fechas dentro del plazo que dio Recursos Humanos (la base rechaza la que no cabe, por cualquier puerta) y, si quiere, uno o varios planos vigentes de Diseño de su código y su área (`guardar_actividad_cronograma`, `codigo_etapa_planos`; el plano que sale queda soltado, no se borra). Lo ve por días de taller (`dias_de_taller_de_los_tramos`); Diseño, Gerencia y Recursos Humanos lo consultan, y Recursos Humanos ve cuántos planos lleva cada actividad, no cuáles. El reporte diario es del área: con más de una etapa del área en el código, la que no empezó no toma su avance (`codigo_interno_etapas_calculado`), y la subetapa sigue a su etapa. Solo el supervisor de Maestranza ve y descarga los DXF de cada código, sueltos o comprimidos (`puede_ver_dxf`; la descarga firma el enlace al tocarla, `/planos/dxf/{id}`), y solo a él le llega el aviso de cada envío nuevo (migraciones 20261120210000 y 20261202100000); los de Producción y Acabados no los ven, y el jefe de producción tampoco (`puede_ver_dxf` pide el área de Maestranza). Desde la migración `20261202100000` (2026-12-02, pedido del puesto de Producción) **consulta la OT**: `ordenes.listar` y `ordenes.ver`, y la aplicación le muestra tres pestañas (Resumen, Expediente y Planos); no tiene permiso para crearla, editarla, cambiar su estado, abrirla desde el taller ni ver sus importes. La `20261202110000` le cierra además, en la base, confirmar la salida y subir el PDF de la OT (`es_supervision_de_area()`); la `20261203100000` (2026-12-03, decisión de Gerencia) deja la OT en solo consulta también en la base: no cambia etapas, no anota avances ni sube sus fotos (`ot_etapas`, `ot_avances`, `ot_avance_fotos`, `ot_verificaciones` por la tabla), no registra el gasto del área por OT ni su comprobante, no recibe ni revisa versiones de plano desde la OT, no propone material desde la OT y no comenta en su bitácora (políticas restrictivas y guardas con `es_supervision_de_area()`). Sigue pudiendo anotar y resolver observaciones de la OT, y todo lo que hace desde el código interno (reporte diario, planos y etapas de su área, V°B° de la ficha con `marcar_vobo_verificacion`, requerimientos). Terminar después de la fecha comprometida y reabrir piden escribir por qué. Le llega el aviso de cada plano nuevo, revisión y anulación de su área. Desde la migración `20261020180000`, en `/subcontratos/area` ve **sin montos ni recibos** los subcontratos que Administración registró para su área (Maestranza, Producción o Acabados): por código interno, quién hace el trabajo, el estado, el inicio, el fin y el avance que su área reportó en el reporte diario; le llega el aviso de cada uno. No lee las tablas: los da `subcontratos_del_area()`. En el reporte diario puede subir varios códigos a la vez (`registrar_reportes_diarios`, un reporte por código). Desde la migración `20261125310000` ve junto a cada etapa quién del personal la lleva («La lleva: …», `responsables_de_etapas`, sin DNI), sin asignarla: la asigna RR. HH. Desde la migración `20261203300000` (StudioGRCI, 2026-12-03), los supervisores de **Acabados y de Producción** ven en `/planos`, con cada código, la **ficha técnica de la unidad** —las medidas generales y las vistas que Diseño adjunta a la OT— y abren cada archivo (`/ficha-tecnica/{id}`), en solo lectura (`puede_ver_ficha_tecnica()`, `ficha_tecnica_de_unidades`: la ficha de una sola OT no anulada, la de más partes y, entre iguales, la más nueva). La ven por su área, consulten o no la OT. El de Maestranza la ve hoy solo porque la Supervisión consulta la OT desde la `20261202100000`: por su área no se le dio. La misma ficha les sale en la sección «Ficha técnica» de cada código (`/seguimiento/codigo?codigo=…&vista=ficha`), a donde llegan desde «Materiales y pedidos»; esa sección la ven también Gerencia y Calidad, que ya veían la ficha en la OT. Ninguno adjunta ni quita la ficha, y con ella no se abre el PDF de la orden. El jefe de producción, que ya la veía por abrir la OT, la ve también aquí. |
| Gerencia | `codigos_internos.ver` | En Códigos internos ve, de cada código, las pestañas Etapas (semáforo contra la fecha comprometida y el avance del reporte diario del área), Planos (con qué área recibió cada revisión) y Materiales (la lista contra lo comprado y lo salido, y lo pedido por RQ). Solo lectura. La pestaña **Archivos** (2026-12-23) junta lo que quien mira ya podía abrir por separado —los planos, los DXF, la ficha técnica, la OT, la cotización aprobada, las facturas y los vouchers, los trámites y las fotos de reportes e ingresos—, cada grupo con su RLS: a Administración (`codigos_internos.ver` también) no le llegan los DXF ni las fotos de los reportes diarios. Los códigos que solo tienen planos, etapas, materiales o DXF también aparecen. |
| Supervisión general (`SUPERVISOR_GENERAL`), Almacén (`ALMACENERO`) | `codigos_internos.seguimiento` | Desde la migración `20261016110000`, en `/seguimiento` ven todos los códigos con lo que Diseño cargó, y de cada uno (`/seguimiento/codigo?codigo=…`) las etapas con su semáforo, la lista de materiales contra lo comprado, lo salido y lo pedido por RQ, y los planos de todas las áreas con su PDF. Almacén entra directo a «Materiales» para tener a tiempo lo que lleva cada unidad. Solo lectura: no reciben planos ni marcan etapas. Desde la migración `20261125310000` ven en `/seguimiento/codigo` quién del personal lleva cada etapa, sin asignarla. |
| Logística y los demás | — | No ven ni los planos, ni sus PDF, ni la lista, ni las etapas. |

### Sin OT para Supervisión, Almacén y Requerimientos

Desde el 2026-10-15 (decisión 15 de DKS: la OT solo la ve Diseño), Supervisión
de área, Supervisión general, Almacén y Requerimientos trabajan por código
interno (`PUESTOS_POR_CODIGO` en `src/lib/dominio/acceso-orden.ts`). La OT sale
de su menú y de sus pendientes; `/ordenes` y `/ordenes/{id}` los mandan a su
reemplazo (Planos y etapas, Seguimiento, Materiales por código o Vehículos), y
el kardex muestra el número de OT sin enlace. El supervisor de área ve los
materiales y los RQ de cada código desde «Planos y etapas» (`codigos_internos.area`).
Desde la migración `20261016120000` **la base tampoco les da ningún permiso
de la OT** (`ordenes.listar`, `ordenes.ver` y, al supervisor,
`ordenes.abrir_taller` y `ordenes.cambiar_estado`). Como `puede_ver_orden` es
`ordenes.ver`, dejan de leer todo lo que cuelga de la OT: Almacén ya no ve en
«Atención» los pedidos de material de una OT del circuito anterior al RQ por
insumo, y Supervisión general ya no ve las OT de cada cliente y unidad ni el
informe semanal de Diseño, que se arma por OT. Lo que trabajan por código no
pasa por la OT y sigue igual (checks 330 a 363). Los V°B° de la verificación
quedan en la OT y ya no los marca nadie: nunca se habían marcado en producción.
Es un DELETE: el conector no lo deja pasar y lo pega DKS en el SQL Editor.

### Ficha del vehículo y revisión de Tesorería para la salida

Migración `20261016110000`, comprobada con los roles reales en local (check
363). La ficha única de ingreso y salida (SIG-FCLIV-001) y la revisión de
Tesorería se llevaban desde la OT (`ot_control_vehicular`, `solicitudes_tesoreria`);
ahora van en cada ingreso a la planta (`/vehiculos/{id}`), con el código interno
del vehículo. Las fichas viejas de la OT quedan como estaban.

| Quién | Permiso | Qué ve o hace |
| --- | --- | --- |
| Requerimientos | `vehiculos.registrar` | Llena la ficha al entrar y la cierra (`guardar_ficha_vehiculo`): lo del ingreso cerrado ya no cambia. Al salir la completa y cierra, la descarga en PDF (`/vehiculos/{id}/ficha/pdf`), la hace firmar y adjunta el escaneo (PDF de hasta 15 MB, bucket privado `fichas-vehiculos`, `adjuntar_ficha_vehiculo_firmada`). Con la salida cerrada y el escaneo, le pide a Tesorería la revisión (`solicitar_revision_salida`); si la observa, la vuelve a pedir. No pide después de que el vehículo salió. Desde la migración `20261020166000` (decisión de StudioGRCI, 2026-10-20) el **trabajo del taller** —fabricación, mantenimiento, garantía y arenado— entraba eligiendo un **código interno con OT vigente** (`vehiculos_codigos_para_ingreso`; desde la `20261120500000` así entran solo la fabricación y el retorno del arenado, y el mantenimiento y la garantía por su OT, ver más abajo): el cliente, el vehículo, la placa y el chasis salen de la unidad y el ingreso queda atado a la unidad y a su OT; el mismo código no entra dos veces sin haber salido. En la fabricación, la revisión de Tesorería se pide recién con el **100 % del avance** del código (`codigo_interno_avance_calculado`), y la salida se marca con el 100 % y la revisión atendida (`vehiculos_estado_de_salida` dice qué falta; la base lo vuelve a exigir al registrar). Desde la migración `20270101100000` el 100 % no basta: las áreas tienen que haber cerrado sus etapas (ver «Cuándo termina la OT y sale su vehículo»). Desde la migración `20261020168000` sale además **al arenado externo** a medio trabajo (`registrar_salida_al_arenado`), sin el 100 % ni Tesorería, y vuelve con el motivo Arenado y su mismo código; la salida final sigue pidiendo todo. Cochera y Otro entran con la placa a mano y salen sin esperar nada, pero no reciben un vehículo cuya OT sigue en el taller, ni por código ni por placa o chasis. |
| Requerimientos y Administración, por garantía | `vehiculos.registrar`, `ordenes.editar` | Desde la migración `20261021120000` (decisión de DKS, 2026-10-21) el vehículo que entra por garantía entra con su **OT de garantía abierta** —la ventana del ingreso ofrece solo esos códigos y muestra esa OT— y su salida no espera el avance del código sino que Administración dé por terminada la garantía desde la OT; después, como los demás, el visto de Tesorería. Desde la `20261120500000`, la unidad con una OT de garantía o de mantenimiento abierta ya no entra por su código, por ningún motivo: entra por esa OT, también al volver del arenado (checks 416 y 455). |
| Requerimientos y Administración, por mantenimiento o garantía | `vehiculos.registrar`, `ordenes.editar` | Desde la migración `20261120500000` (observaciones del área de Requerimientos, 2026-11-20) el mantenimiento y la garantía **no tienen código interno**: van por el **número de su OT** («OT 2921-2026», `codigo_de_la_ot`). Su vehículo entra eligiendo la OT (`vehiculos_ots_para_ingreso`, `registrar_ingreso_vehiculo` con `p_orden`), con la placa y el vehículo de su unidad o anotados si la OT no la tiene; el ingreso por código queda para la fabricación y el retorno del arenado. Los dos salen cuando Administración da por terminado el trabajo desde la OT (`dar_por_terminada_la_garantia`) y con el visto de Tesorería; si salen al arenado, vuelven por su OT, aunque Administración la haya dado por terminada mientras estaban fuera. Los gastos de la pestaña Costos de esas OT se costean en el código de la OT, no en el de la unidad (`codigo_interno_lineas_gastos_ot`). El RQ, la caja, las compras, la salida del almacén y el reporte diario ofrecen esas OT en la lista de códigos (`codigos_internos_para_elegir`, `rrhh_codigos_internos`); un código con forma de OT («OT 9999-2026», o el número solo, «2921-2026») que no es de ninguna, o escrito sin elegirlo de la lista, no entra en ninguna tabla que guarde un código, tampoco por Cochera u «Otro» (check 455). |
| Quien ve el registro (Requerimientos, Administración, Gerencia, Supervisión general) | `vehiculos.registrar` o `vehiculos.ver` | Desde la migración `20261216100000` (pedido 35 de Administración) busca cada ingreso por cliente, RUC o DNI, placa, chasis, código o tipo de unidad, por motivo, por cómo salió y por fecha de ingreso (año, mes, semana o día), y baja el reporte en Excel o PDF (`/vehiculos/reporte`). El cliente de cada ingreso, con su RUC o DNI y el tipo de su unidad, lo da `vehiculos_de_quien` solo para los ingresos que ya ve: Requerimientos no lee la tabla de clientes ni el histórico (`clientes_historial`). El número de la OT de cada ingreso lo da solo a quien ve OT o registra el ingreso: Supervisión general ve el cliente y no la OT. Comprobado con los roles reales: check `568` y `herramientas/banco/probar-e8-clientes-vehiculos.mjs`. |
| Tesorería | `tesoreria.liberar` | En Cuentas por cobrar ve «Salidas de vehículos por revisar» con el código, el pedido y el escaneo firmado (`revisiones_de_salida_pendientes`), y responde revisada u observada con su respuesta (`responder_revision_salida`). El aviso del pedido le llega solo a Tesorería (quien tiene `tesoreria.registrar_cobros`); Gerencia, Administración y Costos tienen el permiso y pueden responder, pero no reciben el aviso. |
| Gerencia, Administración, Supervisión general | `vehiculos.ver` | Ven la ficha, el escaneo y el historial de revisiones de cada vehículo, sin escribir. |
| Los demás | — | No ven ni la ficha, ni el escaneo, ni las revisiones. Las tablas `registro_vehiculo_fichas` y `registro_vehiculo_revisiones` solo se escriben por esas funciones; un pedido o una respuesta no se edita ni se borra. |

## Quién pone cada parte del costo de una OT

Migración `20261001110000_costeo_por_responsable`, comprobada con los roles
reales el 2026-10-01 (check 315 y ensayo de las pantallas, revertidos).

| Parte del costo | Quién la pone | Dónde |
| --- | --- | --- |
| Material | Almacén lo saca; el precio es el de la compra con OC, que manda siempre. El que Almacén anota a mano en un ingreso sin OC vale hasta que Logística fije otro (`almacen.valorizar`), desde el día en que lo fija y sin tocar lo que ya salió; si nunca se compró, el que fija Logística. Si la unidad del material cambia, el precio de antes deja de valer y hay que fijarlo otra vez (migración `20270106120000`) | Kardex, `/compras/valorizacion` |
| Merma | Diseño e Ingeniería (`diseno.merma`) fija el % sobre el material valorizado | Pestaña Materiales de la OT |
| Mano de obra de taller, administrativa y de terceros | RR. HH.: la de taller ajusta por horas la mano de obra de cada código al cerrar la planilla del mes; la oficina, por sus pagos; los terceros, por Subcontratos | `/rrhh` |
| Gastos de área (servicios, transporte, viáticos) | Cada área; Administración revisa | Pestaña Costos de la OT |
| Trámites de placas y comisión de venta | Administración | Pestaña Costos de la OT |
| Servicios del local y gastos de operación | Administración, por mes, con tasa por OT o partes iguales entre las OT de la planilla cerrada de ese mes | `/costos/gastos-generales` |
| Servicios de terceros (fletes y otros) | Pendiente de definir responsable | — |

Una salida por unidad se carga a la OT abierta de esa unidad si tiene una sola;
con dos o más OT abiertas queda en el kardex sin OT.

## Subcontratos y recibos por honorarios

Migraciones `20261015220000_el_subcontrato_tiene_numero` y
`20261015221000_subcontratos_y_recibos_por_honorarios`, comprobadas con los
roles reales en la base local (check 361) y con clic real en el banco
(`herramientas/banco/probar-subcontratos.mjs`). Un subcontrato es un trabajo
que se le encarga a una persona de fuera para una unidad (o para PLANTA) y que
cobra con recibos por honorarios (RxH). Todo va por el código interno. Desde
la migración `20261017100000` (check 365 y el mismo clic real) cada uno va a
Producción o a Acabados, y su supervisor lo ve sin montos; los de antes quedan
sin área hasta que Administración se la pone al corregirlos.

| Qué | Quién | Cómo lo exige la base |
| --- | --- | --- |
| Dar de alta, corregir o dar de baja a un subcontratista (RUC de persona natural, que empieza con 10, y la cuenta donde se le paga) | `subcontratos.gestionar`: Administración (los de mano de obra, RR. HH. con `subcontratos.mano_obra`, desde la `20261201500000`) | `guardar_subcontratista`; un RUC 20 se rechaza: una empresa va como proveedor de Logística. No se borra |
| Registrar un subcontrato (`SC-0001-2026`…): subcontratista, código interno, área (Producción o Acabados, obligatoria desde la migración `20261017100000`), trabajo y lo pactado | `subcontratos.gestionar` (solo tipo «otro»; el de mano de obra lo registra RR. HH.: `registrar_subcontrato_mano_obra`) | `registrar_subcontrato` (la firma sin `p_area` ya no registra: dice que falta el área); avisa al supervisor del área. Corregirlo mientras está vigente (`corregir_subcontrato`, que pone o cambia el área; sin área deja la que tenía), darlo por terminado o reabrirlo (`cambiar_estado_subcontrato`) y anularlo con motivo si no tiene recibos vigentes (`anular_subcontrato`) |
| Subir un recibo por honorarios contra un subcontrato vigente, con su PDF | `subcontratos.gestionar` (tipo «otro») o `subcontratos.mano_obra` (tipo mano de obra); desde la `20261227700000`, también `contabilidad.cargar_rxh` en uno de mano de obra, el que RR. HH. no subió, y anula solo los que subió ella (`exigir_carga_de_recibo_honorarios`, `exigir_anulacion_de_recibo_honorarios`) | `registrar_recibo_honorarios`: el número va una vez por emisor; la retención del 8 % la marca quien copia el recibo y la base calcula lo retenido y el neto. Avisa a quien tiene `subcontratos.pagar`. Se anula con motivo mientras no esté pagado (`anular_recibo_honorarios`) |
| Pagar un recibo con su voucher | `subcontratos.pagar`: Tesorería | `registrar_pago_recibo_honorarios`: paga el neto, un pago vigente por recibo, y avisa a Administración. Se anula con motivo (`anular_pago_recibo_honorarios`) y el recibo vuelve a quedar por pagar |
| Ver subcontratos, recibos, pagos y la cuenta del subcontratista | Administración (`subcontratos.gestionar`), Tesorería (`subcontratos.pagar`), Gerencia y Contabilidad (`subcontratos.ver`): todos, también los de mano de obra; RR. HH., solo los de mano de obra | `puede_ver_subcontratos()` en las cuatro tablas. Las tablas solo se escriben por las funciones de arriba |
| Ver los subcontratos de su área, sin montos | `subcontratos.area`: el supervisor de Maestranza, Producción o Acabados (el jefe de producción, los de las tres) | `subcontratos_del_area()` (migración `20261020180000`): exige el permiso, filtra con `puede_hoja_de_area`, sin anulados, y no devuelve lo pactado, el bruto, la retención, lo pagado ni los recibos. Devuelve inicio, fin y el último avance que el área reportó en el reporte diario (terminado, 100 %). El supervisor no lee las cuatro tablas ni el bucket. `subcontratos_de_mi_area()` sigue en la base pero ninguna pantalla la llama |
| Marcar cuándo empezó y terminó de verdad un subcontrato, de referencia | `subcontratos.area`: el supervisor de su área (el jefe de producción, de las tres) | `marcar_fechas_reales_subcontrato` (migración `20261020201000`): no en el futuro, ni el fin antes del inicio, ni en uno anulado; se puede corregir. Guarda quién y cuándo. Las fechas del contrato no cambian. Administración, Tesorería, Gerencia y Contabilidad las ven en el detalle del subcontrato; el supervisor, en `subcontratos_del_area_con_fechas_reales()` |
| Adjuntar el contrato del subcontrato, al registrarlo o después, y otra versión encima | `subcontratos.gestionar`: Administración (tipo «otro»); RR. HH., con `subcontratos.mano_obra`, el de mano de obra | `adjuntar_contrato_subcontrato` (migración `20261020202000`), en `subcontrato_contratos`: no a uno anulado; un contrato adjunto no se cambia ni se borra, el último es el vigente. Lo ve quien ve los subcontratos (`puede_ver_subcontratos()`); el supervisor no, porque lleva el monto. El contrato de la orden de servicio va con los documentos de la OS (PR de Adquisiciones) |
| Los archivos | Suben Administración (el recibo y el contrato de tipo «otro»), RR. HH. (los de mano de obra), Contabilidad (el recibo de mano de obra que falta, desde la `20261227700000`) y Tesorería (el voucher) | Bucket privado `subcontratos`, ruta `{subcontrato}/{archivo}`, hasta 10 MB, PDF o foto; solo a un subcontrato no anulado. Lo ve quien ve los subcontratos si una fila lo nombra |
| Aprobar u observar el costo de un subcontrato de mano de obra antes de que se paguen sus recibos | `subcontratos.aprobar_costo`: Gerencia (nadie más; el administrador entra por `es_admin()`) | `subcontratos_decidir_costo` (migración `20261214100000`, decisión D4 del plan de Administración): solo desde «Costo por aprobar», con el monto que Gerencia vio (si cambió, lo rechaza), y observar pide motivo. El monto que se aprueba es lo pactado o, si sus recibos vigentes pasan lo pactado, lo que suman (`subcontrato_costo_a_aprobar`). La nota de la aprobación queda en el historial (hasta 500 letras) y va en el aviso a RR. HH. (hasta 300, con «…»); la misma decisión enviada otra vez con otra nota no se da por guardada y lo dice («la primera vez que lo enviaste»), igual que la respuesta de RR. HH.; si hay recibos por pagar, también avisa a Tesorería. Las columnas `costo_*` solo las escribe esa función y la de abajo (`trg_subcontrato_costo`) |
| Responder lo que Gerencia observó y volver a enviarle el costo | `subcontratos.mano_obra`: RR. HH. | `subcontratos_reenviar_costo`: con su respuesta; corregir lo pactado también lo vuelve a «Costo por aprobar» |
| Pagar un recibo de un subcontrato de mano de obra | `subcontratos.pagar`, y que Gerencia haya aprobado el costo | `trg_pago_espera_el_costo` rechaza el pago mientras el costo está por aprobar u observado, o si sus recibos pasan lo que Gerencia aprobó. Un recibo que lleva la suma por encima de lo aprobado devuelve el costo a «Costo por aprobar» y avisa a Gerencia (`trg_recibo_pasa_lo_aprobado`); lo mismo el que pasa lo pactado en uno de mano de obra de antes de la regla (desde ahí esperan a Gerencia todos sus recibos sin pagar, también los que cabían en lo pactado), y el que sube lo que espera a Gerencia se lo vuelve a avisar con la cifra nueva. Mientras el costo espera, a Tesorería no le llega el aviso «Recibo por honorarios por pagar» (`trg_aviso_de_recibo_que_espera`): le llega al aprobarse. Los de antes de la regla (sin `costo_estado`) se pagan como antes |
| Pasar un subcontratista y sus subcontratos a la otra oficina | quien lo lleva hoy: `subcontratos.gestionar` (de «otro») o `subcontratos.mano_obra` (de mano de obra) | `pasar_subcontratista_de_tipo` (migración `20261201500000`); desde la `20261214100000`, uno de mano de obra que lleva la aprobación de Gerencia pasa a «otro» solo cerrado (costo aprobado, recibos pagados y terminado; la aprobación queda en su historial): por aprobar, observado, vigente o con recibos por pagar se saltaría la aprobación, y la ventana del pase nombra los que traban; el registrado en RR. HH. por error, sin recibos, se anula con su motivo. Uno de «otro» que pasa a mano de obra con recibos sin pagar, o vigente, queda en «Costo por aprobar»; el terminado sin aprobación que RR. HH. reabre, también. El que pasó cerrado a «otro» con su aprobación en el historial no se reabre allí (el trabajo nuevo, en un subcontrato nuevo), y su ficha sigue mostrando ese historial |
| Poner o cambiar la foto del contratista | `subcontratos.gestionar` (tipo «otro») o `subcontratos.mano_obra` (mano de obra) | `subcontratistas_poner_foto`, bucket privado `subcontratistas` (solo fotos, 10 MB); la ve quien ve al contratista, y la que ninguna fila nombra solo la quita quien la subió |

Desde la migración `20261214100000` (observaciones de Administración, pedidos 10 a 13) cada contratista tiene su ficha (`/subcontratos/contratistas/[id]` y, el de mano de obra, `/rrhh/subcontratos/contratistas/[id]`) con su foto, sus trabajos y sus recibos con el recibo y el voucher; la lista busca por número, nombre o apellido, RUC, código interno y trabajo; y el reporte de los trabajos por año, mes, semana o día sale en Excel o PDF (`/subcontratos/reporte`), con lo que cada puesto ve. Lo comprueba el check 565.

Desde la migración `20261201500000` (2026-12-01; check 530, 61 pruebas con los roles reales) el subcontrato y el
subcontratista llevan un **tipo**: `MANO_OBRA` (soldadores y demás oficios para producción) u `OTRO`
(lo de antes: todo lo existente queda en `OTRO` y no se reclasifica solo). El tipo no cambia con un UPDATE: solo lo pasa de una oficina a la otra, a mano y con su motivo, quien lo lleva (`pasar_subcontratista_de_tipo`).
Recursos Humanos lleva los de mano de obra y Administración el resto; Producción y Tesorería siguen igual.

| Qué | Quién | Cómo lo exige la base |
| --- | --- | --- |
| Dar de alta al subcontratista de mano de obra, registrar su subcontrato (mismo código interno, área y numeración `SC-…`), corregirlo, darlo por terminado o anularlo, adjuntar su contrato | `subcontratos.mano_obra`: Recursos Humanos | `guardar_subcontratista_mano_obra`, `registrar_subcontrato_mano_obra`; `corregir_`, `cambiar_estado_`, `anular_subcontrato` y `adjuntar_contrato_subcontrato` miran el tipo con `exigir_gestion_del_subcontrato`. Un subcontratista de otro tipo se rechaza. Administración no puede tocar los de mano de obra, ni RR. HH. los de `OTRO` |
| Subir el recibo por honorarios de un subcontrato de mano de obra | `subcontratos.mano_obra`; el que falta, también `contabilidad.cargar_rxh` (migración `20261227700000`) | `registrar_recibo_honorarios` (exige el permiso de su tipo). Lo paga Tesorería como siempre (`subcontratos.pagar`) |
| Ver los de mano de obra | Recursos Humanos solo los de su tipo (`puede_ver_subcontrato_de_mano_obra`, `puede_ver_recibo_de_mano_obra`); Administración, Tesorería, Gerencia y Contabilidad los ven todos (`subcontratos.ver`), sin registrarlos | Las políticas `ver_subcontratistas`, `ver_subcontratos`, `ver_recibos_honorarios`, `ver_pagos_recibo_honorarios`, `ver_subcontrato_contratos` y las de Storage `subcontratos_subir` y `subcontratos_ver` aceptan los dos permisos: el que exige la acción y el de la política son el mismo |
| Ver el avance que Producción reportó de cada uno | `subcontratos.mano_obra` | `subcontratos_de_mano_obra_con_avance()`: último avance del reporte diario, día del último reporte y cuántos reportes; terminado cuenta 100 |
| Pasar a un subcontratista de una oficina a la otra (los soldadores que ya estaban en el padrón de Administración) | Quien lo lleva hoy: `subcontratos.gestionar` si es «otro», `subcontratos.mano_obra` si es de mano de obra | `pasar_subcontratista_de_tipo(id, tipo, motivo)`: motivo de 10 a 500 caracteres; pasan él y sus subcontratos vigentes o terminados (los anulados quedan como evidencia); avisa a la oficina que lo recibe. El tipo no cambia con un UPDATE suelto: las guardas lo rechazan |
| Aviso del pago de un recibo y de su anulación | Va a quien lleva el recibo: `subcontratos.mano_obra` si es de mano de obra, `subcontratos.gestionar` si no; y lleva a su pantalla | `registrar_pago_recibo_honorarios` y `anular_pago_recibo_honorarios` (desde la `20261201500000`) |

La planilla «Subcontratos» de RR. HH. sigue como registro aparte y ahora avisa dónde se llevan (`/rrhh/subcontratos`).

## SSOMA: el reporte de seguridad

Plan 15, entrega 15.1. Migraciones `20261125150000_el_reporte_de_incidente_tiene_numero`
y `20261125150100_ssoma_y_el_reporte_de_incidente`, comprobadas con los roles
reales en la base local (check 472) y con clic real en el banco
(`herramientas/banco/probar-ssoma.mjs`). La carpeta «18) SSOMA (SST)» del SIG
está vacía: el reporte sigue el registro de accidentes, incidentes peligrosos
e incidentes de la R.M. 050-2013-TR (Ley 29783), con número de la casa
`RI-0001-2026`. Es un documento numerado: no se borra, se anula con motivo.

| Qué | Quién | Cómo lo exige la base |
| --- | --- | --- |
| Reportar un accidente, un incidente o una condición insegura (área, lugar, qué pasó, cuándo; del accidente, solo si hubo atención médica, nunca el diagnóstico; hasta 4 fotos) | Cualquier cuenta activa, sin permiso. En el menú de todos, al final, «Reportar › Reportar incidente» (`RUTAS_PARA_TODOS`) | `ssoma_reportar` (`security definer`): exige sesión de una cuenta activa, da el número con `siguiente_correlativo('REPORTE_INCIDENTE')`, anota las fotos y avisa en la campana a quien tiene `ssoma.gestionar`; si nadie de SSOMA tiene cuenta activa, a quien tiene `ssoma.ver` (Gerencia), y devuelve a quién avisó (`ssoma_a_quien_se_aviso`) para que la pantalla no diga «ya le avisamos a SSOMA» sin que sea cierto. El hecho, de los últimos 30 días; SSOMA registra también los más antiguos. Un reenvío idéntico devuelve el mismo; uno distinto con el mismo id dice que ya quedó, y la ventana pregunta por el anterior al volver a abrirse (`useIdDelEnvio('reporte_ssoma')`) |
| Reportar a nombre de un trabajador sin cuenta, eligiéndolo de la lista de RR. HH. (solo nombre, cargo y área) | `ssoma.reportar_por_otro`: SSOMA, Supervisión de área, jefe de Producción y jefe de Taller | `ssoma_personal_para_elegir` y `ssoma_reportar` exigen el mismo permiso; la acción también (`reportarIncidente`). Nunca DNI, cuenta ni costo |
| Ver todos los reportes, con quién reportó, a nombre de quién y las fotos | `ssoma.gestionar` (SSOMA) y `ssoma.ver` (Gerencia, en consulta) | `ssoma_reportes_visibles` y la política `ver_ssoma_reportes` (`puede_ver_reportes_ssoma()`) |
| Ver los suyos, con su recorrido y sus fotos | Quien lo reportó | La misma política, por `registrado_por = usuario_actual()` |
| Ver lo que pasó en su área, sin quién lo reportó ni las fotos | Toda cuenta con `usuarios.area_id` igual al área del reporte (no anulado) | Solo por `ssoma_reportes_visibles` (alcance `AREA`, con el autor, el trabajador, la anulación y las fotos en vacío). La tabla no se la deja leer |
| Anular con motivo (10 a 500 caracteres) | `ssoma.gestionar`: SSOMA | `ssoma_anular_reporte`: congela el reporte y avisa a quien lo reportó. La acción exige el mismo permiso (`anularReporteSsoma`). Nadie lo borra, tampoco el administrador (`fn_ssoma_reporte_guardia`), que además sella la anulación: quién y cuándo los pone la base y sin motivo no entra, venga de donde venga el UPDATE. El mismo pedido repetido entra; otro motivo sobre uno ya anulado se rechaza diciendo el que quedó |
| Las fotos | Sube quien reporta, a su carpeta | Bucket privado `fotos-ssoma`, ruta `{cuenta}/{reporte}/{foto}`, JPEG, PNG o WEBP de hasta 5 MB. La ve quien ve el reporte con su autor; la que ninguna fila nombra solo la ve y la quita quien la subió |

`ssoma_reportes` no lleva `activar_auditoria`: la auditoría copiaría quién
reportó a `audit_log`, que lee Gerencia y el área no debe ver. Una cuenta sin
`area_id` no tiene alcance de área: ve solo lo suyo.

### Clasificar y las acciones correctivas

Entrega 15.2. Migración `20261126151500_ssoma_clasifica_y_acciones_correctivas`,
comprobada con los roles reales en la base local (check 475) y con clic real en
el banco (`herramientas/banco/probar-ssoma-acciones.mjs`). Las acciones no
llevan número propio: van dentro del reporte `RI-…`, que es el documento
numerado. Ni la clasificación, ni la acción, ni su historia se borran.

| Qué | Quién | Cómo lo exige la base |
| --- | --- | --- |
| Clasificar el reporte (accidente mortal, incapacitante o leve, incidente peligroso, incidente o condición insegura), si hubo atención médica y los días perdidos (nunca el diagnóstico) y la causa (10 a 2000 caracteres); corregir la clasificación | `ssoma.gestionar`: SSOMA | `ssoma_clasificar`; la acción exige el mismo permiso (`clasificarReporteSsoma`). Cada corrección se agrega a `ssoma_clasificaciones` (no se cambia ni se borra: `fn_ssoma_solo_se_agrega`); vale la última. El mismo pedido repetido no agrega otra. Un reporte anulado no se clasifica |
| Encargar una acción correctiva: qué hacer (10 a 500), responsable (una cuenta activa) y fecha límite (de hoy a un año) | `ssoma.gestionar`: SSOMA, solo en un reporte ya clasificado | `ssoma_crear_accion` (`ssoma_cuentas_para_asignar` da las cuentas activas con nombre, puesto y área). La acción exige el mismo permiso (`crearAccionSsoma`). Un reenvío con el mismo id devuelve la misma (`useIdDelEnvio('accion_ssoma')`). Al responsable le llega el aviso con el enlace a la acción |
| Ver sus acciones y el hecho que corrigen, sin quién lo reportó, la clasificación, la causa ni las fotos del reporte | El responsable de la acción (cualquier cuenta) | Política `ver_ssoma_acciones` (`responsable_id = usuario_actual()`); el reporte, por `ssoma_reportes_visibles` con alcance `ACCION`. El menú le cuenta las abiertas y las vencidas en «Reportar incidente» |
| Cerrar la acción con una nota (10 a 1000) y de 1 a 4 fotos de lo que se hizo | El responsable; SSOMA también | `ssoma_cerrar_accion`, que decide quién puede (la acción de Next no lo adelanta: `cerrarAccionSsoma`). Las fotos van a `fotos-ssoma` en `{cuenta}/{evento}/{foto}` y las anota `ssoma_anotar_evidencia`. El mismo cierre repetido entra; otro sobre una ya cerrada dice quién la cerró y cuándo. Avisa a SSOMA; si era la última abierta, el reporte pasa a «Corregido» y a quien lo reportó le llega el aviso |
| Reabrir una cerrada (motivo y fecha nueva), reasignar (otra cuenta u otra fecha) y anular una abierta con motivo | `ssoma.gestionar`: SSOMA | `ssoma_reabrir_accion`, `ssoma_reasignar_accion`, `ssoma_anular_accion`; cada acción de Next exige el mismo permiso. Reasignar avisa al nuevo y al anterior; reabrir, al responsable. Una cerrada no se anula: se reabre. Un reporte con acciones vivas no se anula |
| Ver la clasificación, la causa, todas las acciones y su evidencia | SSOMA y Gerencia (`ssoma.ver`, en consulta, sin botones) | `ssoma_seguimiento_de_reportes`, `ssoma_acciones_visibles` (alcance `TODOS`) y `ssoma_historia_de_accion`; políticas por `puede_ver_reportes_ssoma()` |
| Ver qué se corrige en su reporte o en su área, y cómo va, sin la evidencia ni la clasificación | Quien reportó y el área del reporte | `ssoma_acciones_visibles` con alcance `REPORTE`: sin las anuladas, sin fotos ni motivos |

Ninguna de las cuatro tablas lleva `activar_auditoria`: `audit_log` lo lee
quien tiene `auditoria.ver` (Gerencia y Supervisor General), y el Supervisor
General no ve SSOMA. La historia de cada acción, con quién y cuándo, está en
`ssoma_accion_eventos` (check 475, sección 4b). Las acciones vencidas no mandan
un aviso aparte: salen arriba en cada lista y en rojo en el globo del menú. A
SSOMA, en su lista, primero lo que espera por ella: los reportes por clasificar
(del más viejo al más nuevo) y los clasificados sin ninguna acción
(`ssoma_por_atender`).

### Charlas e inducciones (entrega 15.3)

Migración `20261126985000_ssoma_charlas_e_inducciones`, comprobada con los
roles reales en la base local (check 476: SSOMA, Gerencia, RR. HH., Ventas,
Supervisión de área y Supervisor General, nunca ADMIN) y con clic real en el banco
(`herramientas/banco/probar-ssoma-charlas.mjs`). Pantalla `/ssoma/charlas`, en
el menú de SSOMA y en el grupo «SSOMA y Calidad» de Gerencia.

| Qué | Quién | Cómo lo hace cumplir la base |
| --- | --- | --- |
| Registrar una charla o una inducción: tema (5 a 200), quién la dio (texto libre, 3 a 120), fecha (de hoy a 60 días atrás), de 1 a 4 fotos y quiénes asistieron (de 1 a 500 personas activas de RR. HH.) | `ssoma.gestionar`: SSOMA | `ssoma_registrar_charla`; la acción exige el mismo permiso (`registrarCharlaSsoma`). Las fotos van a `fotos-ssoma` en `{cuenta}/{charla}/{foto}`, subidas por quien registra. El mismo pedido repetido devuelve la misma; uno distinto con el mismo id dice que ya quedó (`useIdDelEnvio('charla_ssoma')`). No se edita |
| Elegir a los asistentes de la lista de RR. HH. | `ssoma.gestionar`: SSOMA | `ssoma_personal_para_charla`: solo nombre, cargo, área y si sigue en la planta, del personal activo y de quien se fue en los últimos 60 días. Al registrar, la base acepta solo a quien estaba en la planta el día de la charla (la misma regla que cuenta quién no asistió). Nunca DNI, cuenta ni costo |
| Ver las charlas del mes, cada una con sus fotos y asistentes, y quién no asistió a ninguna en el mes, con la última vez que asistió. Cuenta a quien estaba en la planta ese mes (`fecha_ingreso` antes de que termine, sin `fecha_baja` antes de que empiece), no la lista de hoy | SSOMA y Gerencia (`ssoma.ver`, en consulta, sin botones) | `ssoma_charlas_del_mes`, `ssoma_charla`, `ssoma_asistentes_de_charla`, `ssoma_no_asistieron`, `ssoma_personal_del_mes` (cero para quien no es SSOMA ni Gerencia); políticas de las tres tablas por `puede_ver_reportes_ssoma()`; las fotos, por `ssoma_ver_foto` |
| Anular una charla con motivo (10 a 500): deja de contar como asistencia | `ssoma.gestionar`: SSOMA | `ssoma_anular_charla`; la acción exige el mismo permiso (`anularCharlaSsoma`). El mismo pedido repetido entra; otro motivo sobre una ya anulada se rechaza diciendo el que quedó. Nadie la borra ni la cambia, tampoco el administrador (`fn_ssoma_charla_guardia`, que sella quién y cuándo); los asistentes y las fotos solo se agregan (`fn_ssoma_solo_se_agrega`) |

Una charla y una inducción cuentan igual como asistencia del mes. Las tres
tablas no llevan `activar_auditoria`, por la misma razón que las de arriba: el
Supervisor General lee `audit_log` y no ve SSOMA. RR. HH. no ve las charlas:
la lista de su personal la lee SSOMA, no al revés.

### Inspecciones con lista de verificación (entrega 15.4)

Migración `20261126997500_ssoma_inspecciones_con_lista_de_verificacion`,
comprobada con los roles reales en la base local (check 492: SSOMA, Gerencia,
el responsable de una acción, Ventas y Supervisor General, nunca ADMIN) y con
clic real en el banco (`herramientas/banco/probar-ssoma-inspecciones.mjs`).
Pantalla `/ssoma/inspecciones`, en el menú de SSOMA y en el grupo «SSOMA y
Calidad» de Gerencia. La inspección no lleva número propio: se nombra por su
área y su fecha.

| Qué | Quién | Cómo lo hace cumplir la base |
| --- | --- | --- |
| Mantener la lista de verificación: agregar un punto (5 a 200 caracteres) para todas las áreas o para una, retirarlo y restituirlo | `ssoma.gestionar`: SSOMA | `ssoma_agregar_punto` y `ssoma_activar_punto`; las acciones exigen el mismo permiso (`agregarPuntoSsoma`, `activarPuntoSsoma`). Un punto no se edita ni se borra (`fn_ssoma_punto_guardia`, que sella quién lo retiró y cuándo): las inspecciones ya hechas guardan el texto del día. No entra dos veces el mismo punto vigente en la misma área. La lista nace con diez puntos generales |
| Registrar la inspección de un área: fecha (de hoy a 60 días atrás), planeada o no planeada, observación (hasta 1000) y cada punto vigente del área (los generales y los propios) como conforme, no conforme o no aplica. Cada no conforme lleva lo que se encontró (10 a 500) y su acción: qué hacer, responsable y fecha límite | `ssoma.gestionar`: SSOMA | `ssoma_registrar_inspeccion`; la acción exige el mismo permiso (`registrarInspeccionSsoma`). La base exige todos los puntos, una sola vez, y crea en la misma transacción cada acción de la 15.2 (`ssoma_acciones.respuesta_id`) con su aviso al responsable. El mismo pedido repetido devuelve la misma inspección (`useIdDelEnvio('inspeccion_ssoma')`). No se edita |
| Encargar otra acción a un hallazgo (por ejemplo, tras anular la primera) | `ssoma.gestionar`: SSOMA | `ssoma_accion_de_hallazgo`; `crearAccionSsoma` exige el mismo permiso. No entra en una inspección anulada |
| Cerrar, reabrir, reasignar y anular la acción de un hallazgo | Igual que las de un reporte (tabla de arriba) | Las mismas funciones de la 15.2, que ahora dicen de dónde viene la acción (`ssoma_origen_de_accion`): el aviso lleva a la inspección |
| Ver las inspecciones, cada punto con su resultado, los hallazgos, sus acciones con la evidencia, la última inspección de cada área y la lista de verificación | SSOMA y Gerencia (`ssoma.ver`, en consulta, sin botones) | `ssoma_inspecciones_a_la_vista`, `ssoma_respuestas_de_inspeccion`, `ssoma_inspecciones_por_area`, `ssoma_acciones_a_la_vista` (alcance `TODOS`); políticas de las tres tablas por `puede_ver_reportes_ssoma()` |
| Ver de una inspección solo el hallazgo que le toca y su acción: el área, la fecha, el punto y lo que se encontró | El responsable de una acción vigente (cualquier cuenta) | Las mismas funciones con alcance `RESPONSABLE`: sin los demás puntos, la observación, los conteos ni quién registró. A quien SSOMA le anuló la acción ya no se le abre, como la ficha del reporte en la 15.2 |
| Anular una inspección con motivo (10 a 500): deja de contar como la última del área | `ssoma.gestionar`: SSOMA | `ssoma_anular_inspeccion`; la acción exige el mismo permiso (`anularInspeccionSsoma`). Con acciones vigentes no se anula: primero se anulan las abiertas; una inspección con alguna acción cerrada ya no se anula, queda como evidencia. Nadie la borra ni la cambia, tampoco el administrador (`fn_ssoma_inspeccion_guardia`); las respuestas solo se agregan (`fn_ssoma_solo_se_agrega`) |

Las tres tablas no llevan `activar_auditoria`, por la misma razón que las de
arriba. El área inspeccionada no ve la inspección: ve la acción quien la tiene
a cargo. `ssoma_acciones_visibles` (15.2) se queda para las pestañas abiertas
antes del despliegue; la aplicación lee `ssoma_acciones_a_la_vista`.

### Entrega de EPP por persona (entrega 15.5)

Migración `20261126999100_ssoma_epp_por_persona`, comprobada con los roles
reales en la base local (check 493: SSOMA, una segunda cuenta de SSOMA,
Gerencia, Almacén, Ventas, RR. HH. y Supervisor General, nunca ADMIN) y con clic
real en el banco (`herramientas/banco/probar-ssoma-epp.mjs`). Pantalla
`/ssoma/epp`, en el menú de SSOMA y en el grupo «SSOMA y Calidad» de Gerencia.
La entrega no lleva número propio: se nombra por el número de la salida de
Almacén (`SA-…`). **El kardex no cambia**: las dos tablas solo apuntan a
`movimientos_materiales`, y ninguna función de esta entrega escribe en ella ni
en `materiales`.

| Qué | Quién | Cómo lo hace cumplir la base |
| --- | --- | --- |
| Anotar a quién le tocó el equipo de una salida del almacén de EPP: las personas de la lista de RR. HH., cuánto a cada una y hasta cuándo dura (después del día de la salida y hasta cinco años) | `ssoma.gestionar`: SSOMA | `ssoma_registrar_entregas_epp`; la acción exige el mismo permiso (`registrarEntregasEpp`). Solo de una salida de EPP, solo a quien estaba en la planta ese día, una vez por persona y salida, y sin pasar de lo que salió y no volvió a Almacén. Las guarda todas o ninguna. El mismo pedido repetido devuelve lo mismo (`useIdDelEnvio('epp_ssoma')`). No se edita |
| Leer la lista del personal para marcar: nombre, cargo y área (los activos y quien se fue en los últimos 180 días) | `ssoma.gestionar`: SSOMA | `ssoma_personal_para_epp`. Nunca el DNI, las cuentas ni los costos. Cada salida le dice, solo a quien anota, quién de esa lista no estaba en la planta ese día (`no_estaban`): la ventana no los ofrece |
| Sacar una entrega vigente de «Por renovar» con motivo (5 a 300): ese equipo ya no se le repone | `ssoma.gestionar`: SSOMA | `ssoma_epp_no_se_renueva`; la acción exige el mismo permiso (`eppNoSeRenueva`). El mismo pedido repetido entra; otro motivo u otra cuenta se rechaza diciendo el que quedó. Lo ya renovado no se saca |
| Anular una entrega mal anotada con motivo (10 a 500): lo asignado vuelve a quedar por asignar en su salida | `ssoma.gestionar`: SSOMA | `ssoma_anular_entrega_epp`; la acción exige el mismo permiso (`anularEntregaEpp`). Nadie la borra ni la cambia, tampoco el administrador (`fn_ssoma_epp_entrega_guardia`, que sella quién y cuándo) |
| Decir que lo que queda de una salida no va por persona, con motivo (5 a 300), y deshacerlo con «Repartir» | `ssoma.gestionar`: SSOMA | `ssoma_epp_salida_sin_reparto` y `ssoma_epp_salida_se_reparte`; las acciones exigen el mismo permiso (`eppSalidaSinReparto`, `eppSalidaSeReparte`). La marca no se borra: se deshace, con quién y cuándo (`fn_ssoma_epp_sin_reparto_guardia`). Con la marca puesta no se anota a nadie de esa salida |
| Ver lo que hay por renovar (vencido o a 15 días de vencer, de quien sigue en la planta), el EPP de cada persona, su hoja con el historial y las salidas del almacén de EPP de los últimos 60 días (y hasta 180 las que tienen algo por asignar) con a quién le tocó cada una | SSOMA y Gerencia (`ssoma.ver`, en consulta, sin botones) | `ssoma_epp_entregas_a_la_vista`, `ssoma_epp_por_persona`, `ssoma_salidas_de_epp`; políticas de las dos tablas por `puede_ver_reportes_ssoma()`. De la salida se lee número, fecha, equipo, cantidad y quién recibió; nunca el precio |
| Ver entre sus pendientes las salidas de EPP que esperan reparto y el equipo vencido | `ssoma.gestionar`: SSOMA | `ssoma_epp_por_atender` cuenta lo mismo que la pantalla, sin armar las listas; a quien no ve SSOMA le da ceros. De ahí salen también las cifras del encabezado de `/ssoma/epp`, que Gerencia lee. Gerencia no los lleva entre sus pendientes: consulta |

El estado de una entrega no se guarda, se calcula: vigente, renovada (después
se le anotó otro igual), sin renovación o anulada. Almacén registra la salida
como siempre y no ve a quién le tocó; RR. HH. tampoco: su lista la lee SSOMA,
no al revés. Las dos tablas no llevan `activar_auditoria`, por la misma razón
que las de arriba.

### La lectura de Gerencia (entrega 15.6)

Migración `20261127150600_ssoma_lectura_por_area`, comprobada con los roles
reales en la base local (check 494: SSOMA, Gerencia, Ventas con acciones a su
cargo y RR. HH., nunca ADMIN) y con clic real en el banco
(`herramientas/banco/probar-ssoma-lectura.mjs`). No crea tablas ni permisos: lee
lo que ya anotaron las entregas 15.1, 15.2 y 15.4. Va en `/ssoma`: tres cifras
arriba de las pestañas y la pestaña «Por área».

| Qué | Quién | Cómo lo hace cumplir la base |
| --- | --- | --- |
| Ver los días sin accidentes de la planta (con el último accidente y su área), los reportes abiertos y por clasificar, y las acciones abiertas y vencidas | SSOMA y Gerencia (`ssoma.ver` o `ssoma.gestionar`, en consulta) | `ssoma_seguridad_de_la_planta` (`security definer`, `puede_ver_reportes_ssoma()`); a los demás no les da ninguna fila |
| Ver lo mismo por área, cada área activa y la dada de baja mientras le quede algo abierto o si es la del último accidente de la planta, con el día desde el que cuenta y la fecha límite más vieja de las vencidas; y debajo, cuáles son las vencidas, agrupadas por área | SSOMA y Gerencia | `ssoma_seguridad_por_area`, con la misma puerta; las vencidas, de `ssoma_acciones_a_la_vista` (alcance `TODOS`) |

Accidente es el reporte vigente que SSOMA clasificó como accidente leve,
incapacitante o mortal (vale la última clasificación) o, mientras no lo
clasifique, el que se reportó como accidente; los días se cuentan desde el día
en que pasó, en Lima. Si nunca hubo uno, desde el día en que entró el primer
reporte al sistema (`ssoma_registro_desde`, con la fecha que pone la base y no la
del hecho, que se escribe a mano), y un área creada después, desde que se creó.
Lo que SSOMA reclasificó como incidente y lo anulado no cuentan. Las dos lecturas no devuelven quién reportó, la causa
ni nada de RR. HH.: solo fechas, nombres de área y cuentas. Sus ayudantes
(`ssoma_accidentes`, `ssoma_registro_desde`) no los ejecuta `authenticated`. Las
vencidas no son pendientes de nadie: el responsable las ve en su lista, como
desde la 15.2.

## Calidad: la inspección por código interno y etapa

Plan aparte de las demás áreas, entrega A.1. Migración
`20261126700000_calidad_inspecciona_por_codigo_y_etapa`, comprobada con los roles
reales en la base local (check 491) y con clic real en el banco
(`herramientas/banco/probar-calidad.mjs`). El SIG no trae formato de Calidad: es
el mínimo que aprobó DKS el 2026-11-26 (código interno, etapa o área, conforme o
no conforme, observación y hasta 4 fotos), sin número propio; si la empresa
codifica su formato (`MW-FOR-CAL-1`), se le pone entonces. No restaura las
inspecciones de la OT que retiró la `094`: aquellas colgaban de la OT y
bloqueaban; estas van por código interno, avisan y **no detienen la etapa
siguiente**.

| Qué | Quién | Cómo lo exige la base |
| --- | --- | --- |
| Registrar una inspección: el código interno (de una OT abierta o con etapas de Diseño), su etapa, o el área si el código no tiene etapas; conforme o no conforme, con observación (obligatoria si no es conforme) y hasta 4 fotos | `calidad.inspeccionar`: Control de calidad | `calidad_inspeccionar` (`security definer`) exige el permiso, el mismo que la acción `registrarInspeccion`. La etapa tiene que ser del código y el área la de la etapa. Un reenvío idéntico devuelve la misma (`mismo_envio`, `useIdDelEnvio('inspeccion_calidad')`) |
| A quién le llega lo no conforme | El área de la etapa | `calidad_avisar_al_area`: a la cuenta responsable del área (`responsable_del_area`, de la A.0); si no tiene, a las cuentas activas del área; si el área no tiene ninguna, a Gerencia (`calidad.ver`). La pantalla dice a quién le llegó, no «se avisó al área» sin que sea cierto |
| Ver todas, con las anuladas | `calidad.inspeccionar` (Calidad) y `calidad.ver` (Gerencia, en consulta: no registra, no revisa, no anula) | `calidad_inspecciones_visibles` y la política `ver_calidad_inspecciones` (`puede_ver_toda_la_calidad()`) |
| Ver las de su área, con su recorrido y sus fotos; la anulada, en lectura (el aviso de la anulación lleva a ella) | Toda cuenta activa del área (`usuarios.area_id`) y su responsable (`areas.jefe_id`) | La misma política, por `calidad_es_del_area` |
| Marcar corregido, con nota o foto | El área de la inspección, cuando está «Por corregir» | `calidad_registrar_paso('CORREGIDA')` mira que quien lo marca sea del área; la acción no pide permiso de módulo, porque la base decide por el área. Le llega a Calidad |
| Levantar la observación o volver a observarla (con lo que sigue mal) | `calidad.inspeccionar`: Calidad | `calidad_registrar_paso('LEVANTADA' / 'OBSERVADA_DE_NUEVO')` y la acción `registrarPasoDeCalidad` piden el mismo permiso. Le llega al área |
| Anular una mal registrada, con motivo (10 a 500 caracteres) | `calidad.inspeccionar`: Calidad | `calidad_anular_inspeccion`, el mismo permiso que `anularInspeccion`. Nadie la borra, tampoco el administrador (`fn_calidad_inspeccion_guardia`), que además sella quién y cuándo. Los pasos y las fotos no se cambian ni se borran (`fn_calidad_evidencia_guardia`) |
| Las fotos | Toda cuenta activa sube a su propia carpeta; la foto cuenta solo cuando la anota una inspección o un paso, que exigen ser Calidad o del área | Bucket privado `fotos-calidad`, ruta `{cuenta}/{inspección}/{foto}`, JPEG, PNG o WEBP de hasta 5 MB. La ve quien ve la inspección; la que ninguna fila nombra solo la ve y la quita quien la subió |

Calidad recibe además `codigos_internos.seguimiento`, para abrir el seguimiento
por código desde su menú y desde cada inspección. Gerencia de Producción no
tiene `calidad.ver`: su menú lo lleva otro hilo, y se le puede sumar con una
línea. «Observaciones de calidad» está en el menú de Supervisión de área, Diseño,
Colaborador de Diseño y Almacén, y en el catálogo de los puestos sin menú
propio, con su globo de lo que espera corrección (`pendientes-globales.ts`); a
Calidad el globo le cuenta lo que espera su revisión. Mantenimiento y SSOMA
llevan su menú en otros hilos: hasta sumarlo allí, se enteran por la campana.
Elegida a mano (código sin etapas, o la etapa de siempre sin área), el área es
una de la planta (`areas.es_oficina` falso) y nunca Calidad.

## Garantías: el reclamo del cliente

Plan aparte de las demás áreas, entrega A.2. Migraciones
`20261126990000_el_reclamo_de_garantia_tiene_numero` y
`20261126991000_el_reclamo_de_garantia`, comprobadas con los roles reales en la
base local (check 495) y con clic real en el banco
(`herramientas/banco/probar-garantias.mjs`). El SIG no trae formato de
Garantías: es el mínimo que aprobó DKS el 2026-11-26, con número `RG-0001-2026`
y sin puesto nuevo. No restaura los reclamos que retiró la `094`: aquellos
colgaban de la entrega de la OT y tenían cinco estados; este va por la unidad,
lleva a su OT de garantía (la de la `20261021120000`) y se cierra con su causa.

| Qué | Quién | Cómo lo exige la base |
| --- | --- | --- |
| Registrar el reclamo: la unidad (su cliente queda congelado), qué reclama (10 a 2000 caracteres), quién lo trae, su contacto y hasta 4 fotos | `garantias.registrar`: Agente de Ventas y Gerencia Comercial | `garantias_registrar` (`security definer`) exige el permiso, el mismo que la acción `registrarReclamo`. Un reenvío idéntico devuelve el mismo (`mismo_envio`, `useIdDelEnvio('reclamo_garantia')`); con otros datos dice que ya quedó |
| A quién le llega | Administración y el responsable del área de Garantías (GRT) | A `garantias.atender` y a `responsable_del_area('GRT')`; si ninguna cuenta de Administración lo recibe, a Gerencia (`garantias.ver`). La pantalla dice a quién le llegó |
| Abrir su OT de garantía, o enlazar la que ya abrió | `garantias.atender`: Administración | «Abrir su OT de garantía» lleva a la orden sin cotización con el tipo, el cliente, la unidad y lo que reclama puestos (`/ordenes/nueva?reclamo=`), y al registrarla queda enlazada (`crearOrden` llama a `garantias_enlazar_ot`). La OT tiene que ser de garantía, de la misma unidad, no anulada y no atender otro reclamo. Si su OT se anula, se le enlaza otra. Le llega a quien lo registró |
| Cerrarlo como «No procede», con motivo (10 a 500) | `garantias.atender`: Administración, mientras espera su OT o si la suya se anuló (la OT anulada queda nombrada) | `garantias_no_procede`, el mismo permiso que `noProcede`. Le llega a quien lo registró |
| Anotar la causa (Fabricación, Material, Montaje, Uso del cliente, Desgaste u Otra) y su detalle; el reclamo se cierra | `garantias.causa`: Control de calidad, cuando la garantía está terminada (con la regla 5 en «Avisa», también antes: ver «La garantía sin esperar») | `garantias_anotar_causa`, el mismo permiso que `anotarCausa`; con la regla 5 en «Frena» exige que Administración haya dado por terminada la garantía (`dar_por_terminada_la_garantia`), que le avisa a Calidad (`trg_garantia_terminada_avisa_a_calidad`; sin cuenta de Calidad activa, a Gerencia). Si Administración enlaza una OT cuya garantía ya estaba terminada, el aviso sale al enlazarla (`garantias_avisar_la_causa`) |
| Anular uno sin OT, o con su OT anulada, con motivo (10 a 500) | `garantias.registrar` o `garantias.atender`: Ventas, Gerencia Comercial y Administración | `garantias_anular`, el mismo permiso que `anularReclamo`. Nadie lo borra, tampoco el administrador (`fn_garantia_reclamo_guardia`); lo que dice no se corrige, y cerrado queda como evidencia. Las fotos no se cambian ni se borran |
| Ver todos, con sus fotos | Los cuatro permisos, Gerencia en consulta (`garantias.ver`), las cuentas del área GRT y su responsable | `garantias_reclamos_visibles` y las políticas `ver_garantia_reclamos` y `ver_garantia_reclamo_fotos` (`puede_ver_los_reclamos_de_garantia()`); la tabla no se escribe directo. La pantalla deja entrar con la misma función; a los demás, «Sin permiso». Su copia en la auditoría se lee con lo mismo (política restrictiva `reclamos_de_garantia_con_su_permiso` en `audit_log`): `auditoria.ver` solo no basta |
| Las fotos | Quien registra sube a su propia carpeta; la foto cuenta solo cuando la anota el reclamo | Bucket privado `fotos-garantias`, ruta `{cuenta}/{reclamo}/{foto}`, JPEG, PNG o WEBP de hasta 5 MB |

Los globos: a Administración le cuenta los reclamos que esperan su OT y a
Calidad los que esperan su causa (`pendientes-globales.ts`, con `puede_enlazar`
y `puede_causa` de la base). El área de Garantías no tiene cuentas en
producción: cuando las tenga, su responsable recibe el aviso por la campana, y
las cuentas del área ven los reclamos por su dirección (sin entrada en el menú
ni aviso propio: queda para cuando el área tenga gente). El menú de Gerencia Comercial lo lleva otro hilo: aquí solo se le
sumó Garantías al final de su grupo.

## Trámites: el Tramitador

Plan «El puesto de Tramitador», entrega 1 de 4 (StudioGRCI, 2026-11-26).
Migraciones `20261126997000_el_tramite_tiene_numero`,
`20261126997100_el_tramitador_y_sus_tramites` y
`20261126997200_la_cuenta_del_tramitador`, comprobadas con los roles reales en
la base local (check 498) y con clic real en el banco
(`herramientas/banco/probar-tramites.mjs`). La empresa no tiene formato propio
de trámite: el número es `TR-0001-2026`. El puesto es del área de
Administración (ADM). El expediente con sus archivos, las gestiones con fecha
y el cierre con el documento final son la entrega 2 (migración
`20261127002000_el_expediente_del_tramite`, check 499 y
`herramientas/banco/probar-expediente.mjs`). Los avisos de alta y de
vencimiento son la entrega 3 (migración `20261127004000_los_tramites_avisan_solos`,
check 500 y `herramientas/banco/probar-avisos-de-tramites.mjs`). El enlace con
la OT, las renovaciones y las cifras de Gerencia son la entrega 4 (migración
`20261127170000_el_tramite_nace_de_la_ot`, check 501 y
`herramientas/banco/probar-tramite-de-la-ot.mjs`), al final de esta sección.

| Qué | Quién | Cómo lo exige la base |
| --- | --- | --- |
| Registrar un trámite: su tipo, la unidad y su OT si es de una unidad (el cliente queda congelado), qué se tramita (5 a 300), la entidad, el expediente, cuándo se presentó y su fecha límite | `tramites.gestionar`: Tramitador | `tramites_registrar` (`security definer`) exige el permiso, el mismo que la acción `registrarTramite`. Un reenvío idéntico devuelve el mismo trámite; con otra cosa, dice que ya quedó. Sin fecha de presentación nace «Por iniciar»; con ella, «En trámite». La fecha límite puede ser anterior a ese día: el documento que ya venció también se renueva, y el trámite queda vencido hasta cerrarse; de hace más de diez años no entra, porque es un año mal escrito (migración `20261230700000`, check 593 y `herramientas/banco/probar-renovar-lo-vencido.mjs`). Elige la unidad con `tramites_unidades_para_elegir`, que pide el mismo permiso |
| Llevarlo: por iniciar, en trámite u observado por la entidad (con su nota), su expediente y sus fechas | `tramites.gestionar`: Tramitador | `tramites_actualizar`, el mismo permiso que `actualizarTramite`. El cambio lleva la hora con que la ficha mostraba el trámite (`p_visto`): si cambió después en otra pestaña o en el teléfono, no lo pisa y pide recargar. No toca el tipo, la unidad ni la OT. No vale sobre uno anulado, sobre uno que espera el visto de Gerencia ni, desde la `20261127002000`, sobre uno concluido: ese se cambia solo retirando su documento final |
| Mantener el catálogo de tipos: nombre, entidad, de una unidad o de la empresa, si se renueva, los días de aviso (1 a 5, de 0 a 120) y si sigue en uso | `tramites.gestionar`: Tramitador | `tramites_guardar_tipo`, el mismo permiso que `guardarTipo`. Un tipo no se borra (`fn_tramite_tipo_guardia`): se desactiva. Con trámites, no cambia de unidad a empresa. El alta (`p_alta`) repetida con lo mismo devuelve el tipo que ya quedó; con otra cosa, dice que ya está y manda a «Editar». El trámite guarda el nombre de su tipo y si se renueva como eran al registrarlo (`tipo_nombre`, `se_renueva`): renombrar el tipo no cambia los trámites ya hechos |
| Pedir la anulación, con motivo (10 a 500) | `tramites.gestionar`: Tramitador | `tramites_pedir_anulacion`, el mismo permiso que `pedirAnulacion`. Le llega a quien aprueba; si ninguna cuenta activa puede aprobar, lo dice en vez de dejar el pedido esperando |
| Aprobar la anulación, o no (con motivo, 10 a 500) | `tramites.aprobar_anulacion`: Gerencia | `tramites_resolver_anulacion`, el mismo permiso que `resolverAnulacion`. La respuesta lleva la hora del pedido que la ficha mostraba (`p_pedido`): si se volvió a pedir con otro motivo, la base no responde por ese y pide recargar. Le llega a quien lo pidió. Anulado queda congelado; nadie lo borra, tampoco el administrador (`fn_tramite_guardia`) |
| Ver todos, de las unidades y de la empresa | `tramites.gestionar`, `tramites.ver` o `tramites.aprobar_anulacion`: Tramitador, Gerencia y Administración | `tramites_visibles` y la política `ver_tramites` (`tramites_ve_todos()`: quien aprueba la anulación lee lo que aprueba, aunque no tuviera `tramites.ver`); la tabla no se escribe directo. Su copia en `audit_log` se lee con lo mismo (política restrictiva `tramites_con_su_permiso`) |
| Ver solo los de una unidad | `tramites.ver_de_unidades`: Agente de Ventas y Gerencia Comercial | La misma función y la misma política, con `ambito = 'UNIDAD'`. No leen el catálogo de tipos de la empresa ni la auditoría de los trámites |
| Subir un archivo al expediente: cargo, recibo u otro documento (este dice qué es, 3 a 200). PDF o foto, hasta 20 MB | `tramites.gestionar`: Tramitador | `tramites_adjuntar_archivo`, el mismo permiso que `adjuntarArchivo`. El navegador sube al bucket privado `tramites`, a la carpeta del trámite, y la política `tramites_subir` pide el mismo permiso; la función revisa en Storage que el archivo sea de quien lo anota, su tipo y su tamaño real. El mismo envío repetido devuelve el mismo archivo. No vale sobre uno anulado ni sobre uno que espera el visto de Gerencia; sobre uno concluido sí (el cargo de entrega al cliente) |
| Anotar una gestión con su fecha (no futura ni de hace más de cinco años) y su detalle (5 a 500) | `tramites.gestionar`: Tramitador | `tramites_anotar_gestion`, el mismo permiso que `anotarGestion`. Una gestión no se corrige ni se borra (`fn_tramite_gestion_guardia`): se anota otra |
| Cerrar el trámite con el documento final: su archivo, la fecha del documento y, si el tipo se renueva, hasta cuándo vale | `tramites.gestionar`: Tramitador | `tramites_concluir`, el mismo permiso que `concluirTramite`. No pasa por Gerencia (decisión de StudioGRCI, 2026-11-26: «Solo la anulación»). Solo desde «En trámite» u «Observado»; un trámite tiene un solo documento final en pie (`uq_tramite_documento_final`). La vigencia termina después de la fecha del documento y no pasa de diez años. Concluido deja de contar el plazo y ya no se actualiza (`fn_tramite_guardia`) |
| Retirar un archivo, con motivo (10 a 500) | `tramites.gestionar`: Tramitador | `tramites_retirar_archivo`, el mismo permiso que `retirarArchivo`. Un archivo no se borra (`fn_tramite_archivo_guardia`): queda retirado, con quién, cuándo y por qué. Retirar el documento final reabre el trámite a «En trámite» (`fn_tramite_archivo_reabre`), y es la única forma de reabrirlo: la guardia no lo deja volver con su documento final en pie |
| Ver el expediente y las gestiones | Quien ve el trámite | `tramites_archivos`, `tramites_gestiones` y las políticas `ver_tramite_archivos` y `ver_tramite_gestiones`: quien ve el trámite. Los archivos retirados, solo quien ve todos (Tramitador, Gerencia, Administración); Ventas y Gerencia Comercial no. El archivo se abre por `/tramites/archivo/[id]`, que pide un enlace firmado de 5 minutos con la sesión de quien toca: la política `tramites_ver_archivo` de Storage lo da solo si una fila que esa cuenta ve lo nombra. Sus copias en `audit_log`, con `tramites_con_su_permiso` |

Los avisos (entrega 3), en la campana, sin permiso nuevo:

| Aviso | A quién | Cómo lo hace la base |
| --- | --- | --- |
| «Trámite nuevo: TR-…», con el tipo, la placa y el cliente (o «de la empresa»), quién lo registró y su fecha límite | `tramites.gestionar`: los Tramitadores, salvo quien lo registró | `trg_tramite_avisa_al_registrarse`, después de cada alta, por `avisar_a_permiso` |
| «Por vencer: TR-… · vence en N días» al llegar cada uno de los días de aviso de su tipo antes de la fecha límite (30, 15 y 7 en lo que se renueva; 5 en tarjeta y placas) | `tramites.gestionar`: los Tramitadores | `revisar_tramites()`, que corre pg_cron (`revisar-tramites`) cada día a las 7:00 de Lima. Desde la entrega 4, lo concluido que se renueva ya no avisa «Por renovar»: al llegar el primer día de aviso la revisión abre su renovación (ver abajo) |
| «Venció el trámite TR-…» (fecha límite pasada, sin concluir) | Los Tramitadores y `tramites.aprobar_anulacion`: Gerencia | La misma revisión, una sola vez por fecha. Si el Tramitador corrige la fecha límite, la nueva vuelve a avisar |
| «Renovación abierta: TR-…» (la abrió la revisión al acercarse el vencimiento, o un Tramitador con «Renovar ahora») | `tramites.gestionar`: los Tramitadores, salvo quien la abrió | `trg_tramite_avisa_al_registrarse`, con la vigencia del documento que renueva. La renovación avisa después «Por vencer» y «Venció» como cualquier trámite, también a Gerencia |

Lo que ya se mandó queda en `tramite_avisos` (trámite, tipo, fecha, umbral,
a cuántas cuentas, y una fila por día revisado), que solo la revisión escribe
y que leen quienes ven todos los trámites (`ver_tramite_avisos`, con
`tramites_ve_todos()`). `revisar_tramites` no la ejecuta ninguna cuenta: la
llama el sistema. Los días son corridos, no laborables.

Si los días de aviso del tipo cambian a medio camino, no sale un día de aviso
mayor que uno ya mandado para la misma fecha.

Los globos: a Gerencia le cuenta las anulaciones que esperan su visto; al
Tramitador, los trámites que pasaron su fecha límite, los que están por vencer
(desde el 2026-12-23, con el `por_vencer` de su tipo) y los que la entidad
observó, cada uno una sola vez: el observado que está por vencer cuenta como
observado (`pendientes-globales.ts`, con `puede_resolver_anulacion` y
`puede_actualizar` de la base). Las anulaciones que esperan a Gerencia salen
también en «Por decidir» (`por-decidir.ts`, grupo «Trámites por anular», con
`tramites.aprobar_anulacion`) y, resueltas, en «Decisiones tomadas» (desde la
`20270110110000`: aprobada, como anulación; no aprobada, como «Anulación no aprobada»
con su motivo).

La OT, las renovaciones y la lectura de Gerencia (entrega 4), sin permiso nuevo:

| Qué | Quién | Cómo lo exige la base |
| --- | --- | --- |
| Al terminar la unidad de una OT de **fabricación** (decisión de StudioGRCI, 2026-11-27: «Solo fabricación»), abrir sus trámites: la tarjeta de propiedad siempre y las placas solo si la unidad no tiene placa («Tarjeta siempre, placas sin placa»), «Por iniciar», con fecha límite a 15 días hábiles del término. El término es el día en que el código interno de la OT termina (`codigo_interno_terminado_el`: decisión del 2026-11-27, «Al llegar la unidad al 100 %», y desde la `20270101100000`, con las tres áreas cerradas; ver «Cuándo termina la OT y sale su vehículo»), o el día en que la OT pasa a terminada, entregada o facturada, lo que llegue primero | El sistema: lo hace la base, a nombre de nadie (`registrado_por` vacío, origen «OT») | `ot_abrir_sus_tramites` (`security definer`, revocada a todos), llamada desde dos lados: la revisión de cada mañana (`revisar_tramites()`, que busca las OT de fabricación con su código terminado y sin trámites de la OT; la misma `codigo_interno_terminado_el`) y el disparador propio `trg_ot_abre_sus_tramites` al terminar la OT, que hoy solo puede ADMIN porque ninguna cuenta activa tiene `ordenes.cambiar_estado`. No redefine los disparadores de la OT. Mira el catálogo (`dias_desde_termino_ot` y `solo_sin_placa` del tipo, que el Tramitador cambia en «Editar»); no abre un tipo que la OT ya tiene vivo, ni lo vuelve a abrir (`uq_tramites_de_la_ot`). La OT de reparación o mantenimiento no abre nada. El número se toma solo cuando el trámite va a nacer: la serie TR no deja huecos. Avisa a los Tramitadores como un alta |
| Renovar ahora: abrir la renovación de un concluido que se renueva, del mismo tipo, enlazada al anterior y con fecha límite el día que vence su documento | `tramites.gestionar`: Tramitador | `tramites_renovar`, el mismo permiso que `renovarTramite`. Solo concluido, que se renueva, sin anulación pendiente y sin otra renovación viva (`uq_tramites_renovacion_viva`). El reenvío con el mismo id devuelve la misma. De dónde viene el trámite y lo que renueva no se corrigen (`trg_tramite_origen_fijo`) |
| La misma renovación, sola, al llegar el primer día de aviso de su tipo | El sistema | `revisar_tramites()`: abre la renovación (`tramite_abrir_renovacion`, interna) y saca al concluido viejo de la revisión. Si la renovación se anula, o el tipo ya no se usa, no abre otra sola: al vencer el documento avisa una vez «Venció el documento del TR-…» a los Tramitadores y a Gerencia (`VIGENCIA_VENCIDA`), y «Renovar ahora» la abre a mano si hace falta. Un trámite de unidad del mismo tipo registrado a mano después de concluido cuenta como su renovación: no se abre otra |
| Ver en la OT sus trámites y si la tarjeta y las placas se cumplieron (cumplida, con atraso o hasta cuándo) | Quien ve la OT | `tramites_de_la_orden` (`security definer`), con `puede_ver_orden`. El enlace a la ficha, solo a quien ve los trámites de las unidades (`ve`); Calidad y los demás ven el número y el plazo sin enlace. Cuenta la tarjeta y las placas por su tipo (`de_la_regla`), también las registradas a mano; si una se anuló y no hay otra viva, dice «anulado, sin otro» en vez de «Cumplida». En la OT con plan de etapas de Diseño (todas las nuevas) va en su tarjeta «Trámites de la OT»; en las históricas, dentro de «Fechas clave» |
| Las cifras de la lista: por vencer, vencidos y concluidos este mes, cada una lleva a su vista | Quien ve los trámites: Tramitador, Gerencia, Administración; Ventas y Gerencia Comercial, los de las unidades | `tramites_visibles` da `por_vencer` (abierto y dentro de los días de aviso de su tipo), `vencido` y las renovaciones (`renueva_a`, `renovado_con`, `puede_renovar`) |

## Documentación de unidades y reporte trimestral PRODUCE

Desde la migración `20261216200000` (observaciones de Administración, pedidos 39 a
41, 2026-12-12). Cada unidad tiene una **hoja de documentación**
(`unidad_documentacion`, una por unidad) con lo que pide la hoja «Datos para
documentación de unidad» y el reporte de PRODUCE: actividad (fabricación,
montaje o modificación), fecha, producto, tipo, categoría, marca, modelo,
carrocería, color, medidas, pesos (la carga útil la calcula la base), VIN de 17
caracteres exactos (sin I, O ni Q; vacío mientras no se asigna), ejes, ruedas,
llantas, fórmula rodante, el vehículo de origen (tipo, categoría, marca, modelo,
ejes, ruedas y años, para la tabla II de PRODUCE) y si requiere modificación. Y sus
**documentos** (`unidad_documentos`, bucket privado `documentos-unidad`): DUA,
factura del chasis, certificados, tarjeta de propiedad, factura de Metal Work y
otros. Un documento no se borra ni se cambia: se retira con su motivo y queda
como evidencia.

| Qué | Quién | Cómo lo hace cumplir la base |
| --- | --- | --- |
| Registrar o corregir la hoja | `tramites.gestionar`: Tramitador | `guardar_documentacion_unidad` (`security definer`, exige el permiso o `es_admin()`). La tabla no tiene `grant` de escritura. |
| Subir la factura de Metal Work | `contabilidad.facturar`: Contabilidad | `puede_llevar_documento_unidad('FACTURA_MWP')`, en `adjuntar_documento_unidad` y en la política de subida del bucket. |
| Subir la tarjeta de propiedad | Tramitador o Contabilidad | La misma función, con `tramites.gestionar` o `contabilidad.facturar`. |
| Subir el DUA, la factura del chasis, los certificados y otros | Tramitador | La misma función, con `tramites.gestionar`. |
| Retirar un documento, con motivo | Quien puede subir esa clase | `retirar_documento_unidad`; el disparador `fn_unidad_documento_guardia` rechaza todo `delete` y todo cambio que no sea el retiro. |
| Consultar las hojas, sus documentos y el reporte PRODUCE, y bajarlos en Excel o PDF | `tramites.gestionar`, `tramites.ver` o `tramites.aprobar_anulacion` (Tramitador, Gerencia, Administración) y `contabilidad.facturar` (Contabilidad) | `ve_documentacion_de_unidades()` en las políticas de lectura de las dos tablas y del bucket, y en `documentacion_de_unidades` y `documentos_de_la_unidad`. Ventas y los demás puestos no entran (`/sin-permiso`). |
| Ver si la unidad ya tiene la factura de Metal Work registrada en Facturación (su número) | Quien ve la documentación | `documentacion_de_unidades` (`security definer`) da solo el número de la factura vigente de la unidad (por su OT y su parte, `facturas_venta_unidades`): el Tramitador, Gerencia y Administración leen ese número sin leer `facturas_venta` ni su PDF. Cuenta como presente en lo que falta. |
| Elegir la unidad que no tiene hoja | Tramitador y Contabilidad | `documentacion_unidades_para_elegir` (`security definer`): el Tramitador no lee `unidades` (no tiene `clientes.ver`). |

Pantallas: `/tramites/documentacion` (la lista, con lo que falta de cada unidad y
su reporte por periodo), `/tramites/documentacion/[unidad]` (la ficha) y
`/tramites/produce` (el reporte trimestral: enero a marzo, abril a junio, julio a
septiembre y octubre a diciembre; las dos tablas del formato, «I. Fabricación» y
«II. Vehículos modificados», con todas las unidades marcadas para quitar la que
no va, en Excel o PDF). La fecha de fabricación o de montaje de la hoja decide el
trimestre. Comprobado con el rol real en el check 569 y con clic en el banco
(`probar-e9-documentacion.mjs`: Tramitador, Contabilidad, Gerencia y Ventas).

### El diseño de cada código interno

Migración `20261231100000_el_diseno_de_cada_codigo_interno` (StudioGRCI,
2026-12-23: «permite en trámites agregar diseños a los códigos internos para
poner una imagen», y al verlo: «más que imagen, diseño de los códigos internos»),
comprobada con los roles reales en la base local (check 594)
y con clic real en el banco (`herramientas/banco/probar-imagen-de-codigo.mjs`).
El código no dice cómo es la unidad; con su diseño se reconoce de un vistazo. Se
pone una imagen (el dibujo o el render) o el PDF del plano: el navegador dibuja su
primera hoja, que es la imagen, y guarda además el PDF completo. Va por el código
y no por la unidad, como los planos y los DXF: un código existe desde antes de
tener su unidad registrada. Cada código lleva un solo diseño
vigente; el que se cambia o se quita no se borra, queda en `codigo_imagenes` con
quién y cuándo.

| Qué | Quién | Cómo lo hace cumplir la base |
| --- | --- | --- |
| Poner o cambiar el diseño de un código: una imagen JPG, PNG, WEBP o HEIC, que el navegador achica a 2000 px y hasta 5 MB, o un PDF de hasta 20 MB | `tramites.gestionar`: Tramitador | `poner_imagen_de_codigo` (`security definer`), el mismo permiso que la acción `ponerImagenDeCodigo` y que la política de subida del bucket privado `imagenes-codigo`, que además pide la carpeta de su cuenta. Mira en Storage el tipo y el peso de cada archivo. Recibe la imagen que la pantalla mostraba: si otra persona la cambió mientras tanto, no la pisa y lo dice. Solo códigos de unidades: PLANTA, OFICINA y las OT no llevan |
| Quitarlo | `tramites.gestionar`: Tramitador | `quitar_imagen_de_codigo`, el mismo permiso que `quitarImagenDeCodigo` |
| Ver la lista «Diseños por código», con los que faltan | `tramites.gestionar`: Tramitador | `codigos_internos_con_imagen`, el mismo permiso que la pantalla `/tramites/disenos`. Da el código, la placa, el vehículo y el cliente: el Tramitador no lee `unidades` |
| Ver el diseño al lado del código, y en grande (Códigos internos, Planos y las demás listas de Diseño, Planos y etapas de la supervisión, Seguimiento por código, y la documentación de la unidad) | Quien ya ve códigos internos, los códigos de Diseño, las OT o los trámites: Tramitador, Gerencia, Administración, Contabilidad, Diseño, Supervisión, Almacén y Calidad, entre otros. Portería no | `ve_imagen_de_codigos()`, en la política de lectura de `codigo_imagenes` y en la del bucket. El cuadro pide una copia achicada a `/codigos-internos/imagen/[id]`, que lee la fila y el archivo con la sesión de quien mira, por esas mismas dos políticas. La tabla no tiene `grant` de escritura |
| Abrir el PDF completo | Quien ve la documentación de las unidades o los planos de todas las áreas: Tramitador, Gerencia, Administración, Contabilidad, Diseño, Almacén, Calidad y el Supervisor General. La supervisión de un área ve solo la imagen, y la ventana le dice que es la primera hoja: sus planos siguen siendo los de la suya | `ve_pdf_de_codigos()`, en la política de lectura del bucket (los `.pdf`), en la ruta `/codigos-internos/imagen/[id]/pdf` y en el enlace, que solo sale a quien puede abrirlo |

El diseño va con el código: si a la unidad le corrigen el suyo («Editar OT»), se
queda en el de antes, como sus planos. Ese código sigue en «Diseños por código»,
sin unidad, para quitarlo de ahí, y el nuevo sale entre los que faltan.

## Responsables de área

Migración `20261125205000_el_responsable_de_cada_area_es_una_cuenta`,
comprobada con los roles reales en la base local (check 463) y con clic real en
el banco (`herramientas/banco/probar-responsables-de-area.mjs`). El responsable
de cada área del organigrama es una cuenta, `areas.jefe_id`, y no un nombre
escrito. El nombre que trae el organigrama (`areas.encargado`) se conserva al
lado hasta que todas las áreas tengan su cuenta: dice a quién hay que dársela.
La pantalla nombra cada cuenta por su puesto, como todo el sistema (migración
`109`). La migración no asigna a nadie: las cuentas las pone el administrador
desde la pantalla.

| Qué | Quién | Cómo lo exige la base |
| --- | --- | --- |
| Ver la lista de áreas con su cuenta responsable y las que no tienen | `configuracion.editar`: solo el administrador del sistema | La tarjeta «Responsables de área» de Configuración se pinta solo con ese permiso, el mismo que pide la política. Diseño entra a Configuración por `configuracion.ver` y no la ve; Gerencia y los demás puestos no entran a Configuración |
| Asignar, cambiar o quitar la cuenta responsable de un área | `configuracion.editar`: solo el administrador del sistema | Política `editar_areas` (`es_admin()` o `configuracion.editar`), la misma que exige la acción `asignarResponsableDeArea`. Con otro puesto el UPDATE afecta cero filas y la acción lo dice en vez de dar «listo». La cuenta tiene que estar activa al asignarla (`trg_area_responsable_activo`) |
| Saber a quién se le avisa lo que va «al área» | Toda cuenta activa. Hoy ninguna función avisa todavía por aquí: la van a usar los avisos de Calidad, Garantías, Mantenimiento y SSOMA | `responsable_del_area('CAL')`: la cuenta responsable y activa de esa área, o nada. No devuelve una cuenta que se dio de baja después de asignarla; el área la conserva y la pantalla lo dice («Cuenta dada de baja») hasta que el administrador la cambie. `anon` no la ejecuta |

La tabla `areas` la lee toda cuenta activa (`ver_areas`), como antes: quién
responde por un área no es un dato reservado. Lo que no hace nadie más que el
administrador es cambiarlo.

### Ingeniería responde con la cuenta de Diseño

Migración `20261126998500_ingenieria_responde_con_la_cuenta_de_diseno` (plan de
las demás áreas, entrega A.4), comprobada con los roles reales en la base local
(check 498) y con clic real en el banco
(`herramientas/banco/probar-ingenieria-la-lleva-diseno.mjs`). El organigrama
tiene Ingeniería (ING) y Diseño (DIS), y en el sistema es un solo puesto,
«Diseño e ingeniería», con sus cuentas en el área Diseño: no se parte ni se
crea otra cuenta. Un área puede decir qué otra área la lleva
(`areas.llevada_por_id`); a Ingeniería la lleva Diseño.

| Qué | Quién | Cómo lo exige la base |
| --- | --- | --- |
| Que Ingeniería tenga a quién avisarle sin asignarla aparte | Nadie lo hace a mano: al asignar o cambiar la cuenta de Diseño, la fila de Ingeniería la recibe sola | `trg_area_reparte_su_responsable` la anota en `areas.jefe_id` de las áreas que Diseño lleva y que no tienen una propia, con `areas.jefe_heredado` en verdadero. Corre con el permiso de quien cambió la de Diseño (la política es la misma para las dos filas) y, si alguna no quedó al día, no guarda el cambio. Queda en la auditoría a nombre de esa cuenta. Como va en la fila, la leen sin cambiar todas las funciones que ya leían el responsable: `responsable_del_area`, `calidad_es_del_area`, las de averías y las de garantías |
| Ponerle a Ingeniería una cuenta propia, o quitársela | `configuracion.editar`: solo el administrador del sistema | La misma política `editar_areas` y la misma acción `asignarResponsableDeArea`. Con una propia deja de seguir a la de Diseño, también si se le elige a mano la misma cuenta que tiene Diseño (la acción manda `jefe_heredado = false`); al quitársela, `trg_area_llevada_por` le anota otra vez la de Diseño. La marca `jefe_heredado` solo es verdadera si la cuenta es la misma del área que la lleva: escrita a mano se acepta solo si es verdad, y no sirve para colar una cuenta dada de baja |
| Decir qué área lleva a otra | `configuracion.editar`: solo el administrador del sistema, y hoy sin pantalla (lo dejó la migración) | `trg_area_llevada_por`: un área no se lleva a sí misma, la que la lleva existe y está activa, y no hay cadenas (la que lleva a otra no puede ser llevada). Si deja de ser llevada, la cuenta heredada se va con eso; la propia se conserva |

Lo que no cambia: qué ve cada cuenta por su área. Las listas «de tu área»
(requerimientos, SSOMA) van por `usuarios.area_id`, que para Diseño e ingeniería
es Diseño.

Lo que sí cambia sin haberlo tocado: todo lo que lee `areas.jefe_id` de
Ingeniería encuentra ahora la cuenta de Diseño. Además de los avisos de Calidad,
Averías y Garantías, la inspección de SSOMA (`areasParaInspeccionar`) propone
esa cuenta como responsable de la acción cuando el área inspeccionada es
Ingeniería.

Cuentas dadas de baja:

- Si la cuenta **propia** de Ingeniería se da de baja, pasa lo que en cualquier
  área: nadie responde hasta que el administrador la cambie o la quite, y la
  pantalla lo marca. No vuelve sola a la de Diseño.
- Si la que se da de baja es la **de Diseño**, Ingeniería la conserva igual que
  Diseño: las dos filas lo marcan, a ninguna se le avisa, y cuando la cuenta
  vuelve de alta responde otra vez por las dos sin tocar nada.
- Si la cuenta propia de Ingeniería se **borra** de Auth (no es lo normal: las
  cuentas se dan de baja), la llave la deja en nulo y la fila recibe la de
  Diseño.

## El padrón de equipos de la planta

Migración `20261125160000_el_padron_de_equipos`, comprobada con los roles reales
en la base local (check 462) y con clic real en el banco
(`herramientas/banco/probar-equipos.mjs`). El padrón sale de la hoja de máquinas
y herramientas de la planta y respeta sus códigos (`AM-04-06`, `TRO-14-03`,
`REC-02`): el grupo y un correlativo. Si el código va vacío, la base pone el que
sigue en la categoría (`equipos_codigos_que_siguen` lo adelanta en el alta). No
guarda costo, proveedor ni factura.

| Qué | Permiso | Quién lo tiene |
| --- | --- | --- |
| Ver el padrón y sus categorías | `equipos.ver`, `equipos.gestionar` o `equipos.asignar` (política `ver_equipos`) | Mantenimiento, Almacén, Gerencia |
| Dar de alta, corregir, cambiar el estado y dar de baja; agregar categorías | `equipos.gestionar` (políticas `crear_equipos` y `editar_equipos`, las mismas que exigen las acciones) | Mantenimiento |
| Reactivar un equipo dado de baja, diciendo por qué | `equipos.gestionar` (`equipo_reactivar`, que corre con la política `editar_equipos`) | Mantenimiento |
| Cambiar solo quién lo tiene («a cargo de») | `equipos.asignar` (`equipo_cambiar_a_cargo`, que no toca ninguna otra columna) | Mantenimiento, Almacén |
| Leer la historia de bajas (`equipo_bajas`) | los mismos tres que leen el padrón; nadie la escribe a mano | Mantenimiento, Almacén, Gerencia |
| Ver la historia de cada equipo (`/equipos/[id]`) y la lectura de arriba del padrón: parados hoy y los que más fallan | los mismos tres que leen el padrón, o ver todas las averías (`equipos_historia`, desde la `20261126995000`; la pantalla exige los mismos tres). Las cifras cuentan todos los reportes del equipo; la lista de reportes trae solo los que quien mira ya ve (`averias_visibles`) | Mantenimiento, Almacén, Gerencia |

- **Un equipo no se borra**, tampoco por el administrador: se da de baja con su
  motivo, quién y cuándo (los sella la base), y queda congelado hasta que se
  reactive. Reactivar pide el motivo y solo entra por `equipo_reactivar`; la
  baja y la reactivación quedan en `equipo_bajas`, que escribe el disparador.
  Una categoría con equipos no cambia de prefijo.
- «Editar» no trae «a cargo de»: se cambia solo con su botón, que toca esa
  columna y nada más. Así la corrección de Mantenimiento no devuelve el nombre
  que había cuando se pintó la lista y no borra lo que Almacén anotó entretanto.
- Almacén tiene `equipos.asignar` sin `equipos.gestionar`: un `update` suyo a la
  tabla afecta cero filas, y por eso su único camino es la función.
- Gerencia consulta: abre `/equipos` desde su menú y no ve botones. Desde la
  `20261126995000` (entrega 16.4) arriba del padrón lee **parados hoy** (desde
  cuándo, cuánto lleva y qué reporte lo detiene, o «parado a mano en el
  padrón») y **los que más fallan** en 90 días (más averías; entre iguales, más
  horas parado; después, más repetidas). Cada código lleva a la **historia del
  equipo**: cómo está hoy, averías, tiempo parado, repetidas, cuántas veces no
  quedó bien y cada reporte con lo que hizo Mantenimiento.
- **Cómo se cuenta la historia** (`equipos_historia`): averías sin las anuladas;
  tiempo parado, la suma de las horas que Mantenimiento anotó en cada cierre
  (también en los que después no quedaron bien), y el paro de hoy aparte; una
  avería **repite** si se reportó antes de 30 días desde que se cerró otra del
  mismo equipo (`averia_que_repite`); los 90 días se cuentan por la fecha de
  Lima. Almacén ve las cifras de todos los equipos, pero la lista de reportes
  solo trae los suyos y los de su área: la pantalla dice cuántos no ve.
- Ventas, Logística y los demás puestos no entran: `/equipos` los manda a
  «sin permiso» y la tabla les devuelve cero filas. Para reportar una avería
  buscan el equipo por `averias_equipos_para_elegir()`, que da solo código,
  nombre, marca, área, ubicación y estado de los activos (ver abajo).

## Las averías de equipos

Migraciones `20261126100000_la_averia_tiene_numero` y
`20261126100100_reportar_una_averia` (Plan 16, entrega 16.2),
`20261126950000_atender_una_averia` (entrega 16.3) y
`20261126995000_la_historia_de_cada_equipo` (entrega 16.4), comprobadas con los
roles reales en la base local (checks 465, 466 y 467) y con clic real en el banco
(`herramientas/banco/probar-averias.mjs`, `probar-atender-averias.mjs` y
`probar-historia-equipos.mjs`: Ventas, Calidad, el supervisor de Maestranza, el
de Producción, Almacén, Gerencia y Mantenimiento). Cada reporte es un documento
numerado `AV-0001-2026` (serie `AV`, por año): no se borra, ni el
administrador; se anula con motivo, quién y cuándo, y queda congelado.

| Qué | Permiso | Quién lo tiene |
| --- | --- | --- |
| Reportar una avería o una posible avería, con hasta 4 fotos | ninguno: cualquier cuenta activa (`averias_reportar`, la única puerta; la tabla no tiene `grant insert`) | Todos los puestos. «Reportar avería» está en el menú de todos |
| Buscar el equipo al reportar | ninguno (`averias_equipos_para_elegir`, solo los activos y sin «a cargo de») | Todos |
| Ver un reporte, sus fotos y su recorrido | `averias.atender` o `averias.ver` ven todos; `ssoma.gestionar`, los que son un riesgo para las personas; los demás, los que reportaron y los de los equipos de su área (política `ver_averias`, `averias_visibles`, `recorrido_de_averias`, bucket `fotos-averias`). El área es la del equipo al reportar; las de la cuenta, la de `usuarios.area_id` y las que tiene a cargo como responsable (`areas.jefe_id`), aunque trabaje en otra: el aviso le llega y lo tiene que poder abrir | Mantenimiento y Gerencia, todos; SSOMA, los de riesgo; cada persona, lo suyo, lo de su área y lo del área que tiene a cargo |
| Anular un reporte mal hecho, con motivo de 10 a 500 letras | `averias.atender` (`averias_anular`; la pantalla pide el mismo). Por atender o en atención; la que Mantenimiento ya cerró no se anula | Mantenimiento |
| Atenderla: anotar o corregir el diagnóstico | `averias.atender` (`averias_atender`; la acción `atenderAveria` pide el mismo). La tabla no tiene `grant update`: la única puerta es la función | Mantenimiento |
| Enlazar o quitar el RQ de los repuestos, con qué repuesto | `averias.atender` (`averias_enlazar_rq`, `averias_quitar_rq`, y `averias_rq_para_enlazar` para buscarlo: los RQ vivos de los últimos 180 días). Solo en atención. El enlace no se borra: se quita con quién y cuándo (`averia_requerimientos`, sin `grant` de escritura) | Mantenimiento |
| Ver los RQ enlazados y cómo van | quien ve la avería (`averias_rq_enlazados`, política de `averia_requerimientos`): el número, el estado y qué repuesto. El enlace a la pantalla del RQ sale solo a quien puede leer **ese** RQ (desde la `20261126996000`: todos, o los de su área con `requerimientos.area`) | Quien ve la avería |
| Cerrarla con el trabajo hecho y las horas parado | `averias.atender` (`averias_cerrar`; la acción `cerrarAveria` pide el mismo). El equipo vuelve a operativo si seguía parado por ella; si otro reporte vigente lo detiene, sigue parado por ese | Mantenimiento |
| Confirmar que quedó bien, o devolverla con lo que sigue fallando (10 a 500 letras) | ninguno: quien la reportó; si su cuenta ya no está activa, el responsable activo del área del equipo (`areas.jefe_id`) o quien tiene `averias.atender` (`averias_puede_confirmar`, desde la `20261126995000`; la usan `averias_confirmar` y la guarda `fn_averia_guardia`, y la acción `confirmarAveria` no exige permiso). «No quedó bien» la reabre y, si detenía el trabajo, deja el equipo parado otra vez | Quien la reportó, cualquier puesto; sin su cuenta, el responsable del área o Mantenimiento |

- **A quién avisa la campana:** a quien tiene `averias.atender` (Mantenimiento);
  al responsable del área del equipo (`areas.jefe_id`, si está activo y no es
  quien reporta), con «(en tu área)»; y, si es un riesgo para las personas, a
  quien tiene `ssoma.gestionar`. Si no hay nadie con `averias.atender`, o hay
  riesgo y nadie con `ssoma.gestionar`, el aviso va a Gerencia (`averias.ver`)
  para que no se pierda. El verde de la pantalla dice a quién se avisó.
- **La avería que detiene el trabajo** deja el equipo **parado** en el padrón,
  con el número en su nota, si no lo estaba ya. Desde la `20261126995000` la
  nota dice solo «Avería AV-…: detiene el trabajo.» (o «sigue fallando.» si
  volvió): el padrón lo lee Almacén, que no ve los reportes de otras áreas, y
  antes la nota copiaba lo que escribió quien la reportó. Las notas ya escritas
  se acortaron en la misma migración. La posible avería y la que no
  detiene no cambian su estado. Si Mantenimiento anula el reporte y el equipo
  sigue parado por él (mismo `estado_desde`), vuelve a como estaba; si alguien
  ya lo cambió, no se toca; y si otro reporte vigente del mismo equipo dice que
  detiene el trabajo, sigue parado.
- **El mismo envío repetido no entra dos veces:** el reporte lleva el id del
  envío (`mismo_envio`, `REPORTE_AVERIA`); tres toques dan un reporte y una
  anulación repetida contesta lo mismo.
- **Quien reporta ve el recorrido** (`recorrido_de_averias`): reportada (y si
  paró el equipo), en atención, cerrada con sus horas, «no quedó bien» cada vez
  que se devolvió, y confirmada; lo que falta, con quién lo tiene y los días de
  espera. Cada paso queda en `averia_pasos`, que no se corrige ni se borra.
- **Los estados:** por atender (`REPORTADA`), en atención (`EN_ATENCION`), por
  confirmar (`CERRADA`), quedó bien (`CONFIRMADA`) y anulada. Ningún paso se
  salta: un disparador (`fn_averia_guardia`) deja solo los cambios de la tabla
  de arriba, sella quién y cuándo, y deja congeladas la confirmada y la anulada.
- **La bandeja de Mantenimiento** (`/averias`, «Por atender») ordena por
  gravedad (la que detiene el trabajo y es un riesgo, la que detiene, la de
  riesgo, la avería, la posible avería) y, dentro de cada una, por días en
  espera. «Por confirmar» trae las que esperan a quien las reportó.
- **A quién avisa al cerrar:** a quien la reportó, «confirma si quedó bien», si
  su cuenta sigue activa (si no, el cierre no dice «le avisamos» y la avería
  queda por confirmar). Si dice que no, a quien tiene `averias.atender`: «No
  quedó bien: … vuelve a Mantenimiento»; sin nadie de Mantenimiento activo, a
  Gerencia (`averias.ver`), y la pantalla dice a quién llegó. Quien reportó ve
  arriba de su lista «¿Quedaron bien?» con las suyas por confirmar (también
  Mantenimiento o Gerencia, si reportaron una), y en «Te toca» del inicio;
  Mantenimiento ve ahí las que tiene por atender.
- **Al cerrar, el equipo** vuelve a operativo si seguía parado por esa avería;
  si sigue parado por otra razón (Mantenimiento lo paró a mano en Equipos), el
  cierre lo dice para que lo cambie en Equipos. El diagnóstico lleva el nombre
  de quien lo escribió o lo corrigió (`diagnostico_por`, sellado por la base).
- **Si quien la reportó ya no tiene cuenta** (decisión de StudioGRCI del
  2026-11-26: «El jefe del área, o Mantenimiento»), al cerrar se le avisa al
  responsable del área, si está activo y no es quien cierra: «quien lo reportó
  ya no tiene cuenta, confirma tú si quedó bien». El cierre dice quién
  confirma (`averias_cerrar` devuelve `confirma`). La avería sale en su
  «¿Quedaron bien?» y en «Te toca»; también la puede confirmar Mantenimiento,
  y es quien lo hace si el área no tiene responsable. El paso queda a su nombre y el recorrido dice «en lugar de
  quien la reportó». Gerencia no confirma: consulta. Si la cuenta se da de baja
  después del cierre no llega aviso, pero la avería aparece igual en «Te toca»
  del responsable y de Mantenimiento.
- **La avería que repite** otra del mismo equipo lo dice en la bandeja, en su
  ficha y en la historia del equipo («Repite la AV-…»). Desde la ficha, quien ve
  el padrón abre la historia del equipo.
- Gerencia consulta: ve la lista de todos y cada ficha, sin «Atender», «Cerrar»
  ni «Anular». Los demás no ven los botones de Mantenimiento.

## Mantenimiento de unidades: las OT del puesto

Plan aparte de las demás áreas, entrega A.3. Migraciones
`20261126996000_mantenimiento_de_unidades` y
`20261126996500_las_funciones_del_rq_miran_el_area`, comprobadas con los roles reales en
la base local (check 497) y con clic real en el banco
(`herramientas/banco/probar-mantenimiento-unidades.mjs`). No hay formato ni
numeración nuevos: el mantenimiento de la unidad de un cliente ya se seguía por
el **N.º de su OT** («OT 2921-2026», migración `20261120500000`), que hace de
código en el RQ, el reporte diario, las compras y el costeo. Faltaba dárselo al
puesto de Mantenimiento, que es uno solo (el de Equipos y Averías).

| Qué | Permiso (acción y política o función) | Quién |
| --- | --- | --- |
| Ver las OT de mantenimiento aprobadas (`/mantenimiento`): cliente, placa y vehículo (los de la unidad, o los que se anotaron en su ingreso si la OT no tiene unidad), qué hay que hacer, fecha comprometida, la prioridad cuando es alta o urgente, si el vehículo está en la planta, si ya se dio por terminada y el último reporte de su área. Las abiertas (por fecha comprometida) y las 30 últimas terminadas; nunca el borrador ni la anulada, ni la de garantía, que sigue con Producción | `mantenimiento.ots` (`mantenimiento_ots()`; la pantalla exige el mismo). Sin montos, y sin `ordenes.ver`: la tabla de órdenes sigue cerrada para el puesto | Mantenimiento |
| Pedir los materiales de una OT («Nuevo RQ» en su tarjeta): RQ de operación de su área, con el N.º de la OT como código | `requerimientos.area` (`emitir_requerimiento` → `rq_exigir_del_area`: solo su área y solo de operación). Corrige y anula solo los que registró. El área MNT pide por el RQ de operación (`areas.requerimiento`) desde esta migración | Mantenimiento (y los supervisores, cada uno para su área) |
| Subir el reporte del día de una OT («Reportar el día»), con personal, horas y fotos | `reporte_diario.registrar` (`registrar_reporte_diario`). Lo validan Gerencia y RR. HH. como a los demás. Desde esta migración la lista de personal y el disparador aceptan también a la gente de planilla de taller del área de Mantenimiento, además de Maestranza, Producción y Acabados (`reporte_diario_personal_disponible`, `fn_reporte_diario_solo_gente_del_taller`) | Mantenimiento |
| Registrar el ingreso y la salida del vehículo por la OT | `vehiculos.registrar` (sin cambio) | Requerimientos |
| Dar la OT por terminada | `ordenes.editar` (`dar_por_terminada_la_garantia`, sin cambio). Mantenimiento avisa; no la cierra | Administración |
| Consultar estas OT | `ordenes.ver`, en Órdenes de trabajo (sin cambio). `/mantenimiento` no es de Gerencia | Gerencia |

- **En Requerimientos** (`/requerimientos`) Mantenimiento ve «Por OT» (su lista
  de OT) y «De tu área»; la pantalla no le ofrece «Todas las áreas» ni «RQ por
  unidad», que lo devuelve a su lista.
- **Lee solo los RQ de su área, también en la base.** `requerimientos.area`
  dejaba leer los de todas (`puede_ver_requerimientos()`), y no se notaba porque
  el supervisor de área tiene además `requerimientos.ver`. Mantenimiento es el
  primer puesto que lo recibe solo, y la migración acota las cinco políticas de
  lectura del RQ al área de la cuenta. El enlace `?rq=` de un RQ de otra área le
  dice «Ese requerimiento no está o no lo puedes ver». Una cuenta sin área no
  lee ninguno. Las notas de las salidas (`notas_de_conformidad`), la única
  función de los RQ que lista sin que le pasen ids, también quedan por área.
  Y las funciones que reciben ids (`avance_de_requerimientos`,
  `entregado_…`, `metrado_…`, `recorrido_…`, `salidas_…`) y las dos de la foto
  de una salida filtran con `rq_que_leo()` y `leo_el_rq_de_la_linea()`
  (migración `20261126996500`): con el id de un RQ de otra área no contestan
  nada, ni la ruta de la foto. A quien lee todos los RQ no le cambia nada.
- **Lo que queda abierto, a propósito:** la ventana «Enlazar RQ» de una avería
  (`averias_rq_para_enlazar`, migración `20261126950000`, del plan de
  Mantenimiento de equipos) le sigue mostrando a Mantenimiento hasta 300 RQ
  vivos de **todas las áreas y de los dos tipos**, con su número, su área, su
  código, su estado y el comienzo de la justificación. Es para enlazar el RQ
  con que otra área pidió el repuesto, pero es más de lo que lee de la tabla.
  Con esos ids ya no llega a nada más. Si la lista debe dar solo los RQ de su
  área es una decisión de DKS y queda anotada en el PR.
- **El justificante de una corrección** se quita de Storage solo si ninguna
  corrección lo nombra, y eso se pregunta por encima del RLS
  (`justificante_anotado`): con la lectura por área, a una cuenta que cambia de
  área se le habría escondido su corrección y habría podido quitar un
  justificante ya anotado.
- **El último reporte** de cada OT es el del área de quien mira: si Producción
  reporta un apoyo en la misma OT, a Mantenimiento no se le cuenta como suyo.
- **El reporte de hoy** se le pide solo el día en que una OT de mantenimiento
  abierta y sin pausa tiene su vehículo en la planta: el puesto no trabaja
  unidades todos los días.
- **Por asignar en producción** (no se crea ni asigna nada desde las
  migraciones): la gente de Mantenimiento que va en el reporte la registra
  RR. HH. en Personal, con el área de Mantenimiento y la planilla de taller.

## El control de compras de Almacén

Migración `20261126160000_el_control_de_compras_de_almacen`, comprobada con los
roles reales en la base local (check 472) y con clic real en el banco
(`herramientas/banco/probar-control-de-compras.mjs`). Reemplaza el Excel
«CONTROL DE FACTURAS» de Almacén: cada OC y OS no rechazada ni anulada sale sola
el día de su emisión, con lo que se compró, el proveedor, el destino, el peso y
el monto con IGV. Almacén anota lo que trae el proveedor: las facturas (hasta
diez por orden), la guía y si el producto es local o enviado por agencia; o que
la compra es de caja chica y no lleva comprobante, y entonces no espera factura
en este control (migración `20270128100000`, check 740). Queda quién la marcó y
cuándo. Es solo de esta pantalla: el control documental de Logística y el aviso
de la OC sin factura siguen pidiendo el comprobante. Con varias facturas, el
control dice cuáles de las que anotó Almacén no están todavía en el sistema
(`facturas_sin_registrar`), y el Excel, «1 DE 2».

| Qué | Permiso | Quién lo tiene |
| --- | --- | --- |
| Ver el control y descargarlo en Excel (`control_de_compras_almacen`, `/almacen/compras`) | `almacen.ver`, `adquisiciones.ver` o `tesoreria.ver_documentos` | Almacén, Contabilidad, Tesorería y Gerencia, en su menú; también lo abren Logística, Costos, Costos y Materiales y Supervisión general, que ya leen las OC |
| Anotar o corregir las facturas, la guía, «Producto local o enviado», la compra de caja chica sin comprobante y la observación (`anotar_documentos_recibidos`) | `almacen.recibir`, el mismo que exige la acción | Almacén |
| Recibir lo que falta de una compra que llegó incompleta, «Recibir lo que falta» (`lineas_por_recibir_sin_entrega`, `registrar_recepcion_material`) | `almacen.recibir`, el mismo que exige la acción | Almacén. Desde la migración `20270105100000` también la que dejó el conductor (check 650): lo observado en «Ingresos por validar» no cierra la compra, y lo que llega después entra contra la misma OC, sin motivo y aunque la regla 18 esté en «Frena». Lo que espera validarse o reponerse no sale aquí |
| Leer `recepcion_documentos_compra` | los mismos tres que leen el control (política `ver_recepcion_documentos_compra`) | Los mismos puestos que leen el control |

- Nadie escribe `recepcion_documentos_compra` directo: no tiene `grant` de
  insert ni update, y la función valida la orden, el número y la persona.
- Es una marca, no un documento numerado: se corrige, y vaciar un número quita
  su marca. La auditoría guarda cada cambio.
- Una pantalla vieja no pisa lo que anotó otra: la pantalla manda cuándo
  cambió la fila que mostró (`p_mostrado`) y, si cambió después, la base lo
  rechaza con «Lo recibido de … cambió después de que lo abriste…»; la ventana
  ofrece «Ver lo de ahora», que junta en los campos lo que anotó cada una y dice
  qué se quita al guardar. El mismo envío repetido no falla.
- La ventana de una pestaña de antes de la `20270128100000` manda una sola
  factura: la firma de antes de `anotar_documentos_recibidos` conserva lo que esa
  ventana no enseña y, si la orden tiene varias y le cambian la que muestra, pide
  volver a cargar la pantalla.
- El material se cuenta por línea con `cuenta_de_la_linea_de_compra` (el
  ingreso verificado y la recepción directa, menos lo devuelto; lo devuelto con
  nota de crédito, sin reposición, ya no se espera): «Llegó» solo con todo,
  «Llegó una parte» si falta, «Observado» si Almacén la observó sin que entrara
  nada, y «Por aprobar» la que Gerencia no aprobó todavía.
- La OC con boleta cuenta como registrado solo el comprobante que registró
  Contabilidad, no el que Logística adjuntó a la OC.
- No dice el estado del pago: ese es de `trazabilidad_de_compras`
  (Adquisiciones). Sí dice el comprobante de la OC que Contabilidad ya registró
  (`facturas_de_la_compra`) o el que se adjuntó a la OS.
- En el menú: Almacén y Gerencia, en su grupo «Almacén»; Contabilidad y
  Tesorería, en «Consultas».

## El gasto operativo por área

Desde la migración `20261127190000` (plan del gasto operativo, entrega 2; DKS,
2026-11-27: lo que Producción, Maestranza y Acabados piden para trabajar va
como gasto operativo, no como costo de una unidad). `/gasto-operativo` lee
`public.gasto_operativo(desde, hasta)`: lo que se cargó a PLANTA con la misma
regla de «suma» que el costeo de códigos (`codigos_internos_costo_calculado`),
por área y por mes, sin las compras (decisión B: cuenta al salir del almacén).
Desde la `20270123100000`, la OC directa de un área para PLANTA, que no pasa por
el almacén, sí cuenta, en el grupo `COMPRAS_AREA` y en el área que la hizo.

| Permiso | Quién lo tiene | Qué ve |
| --- | --- | --- |
| `gasto_operativo.ver` | Gerencia, Administración | Todas las áreas y todos los grupos: herramientas e insumos, mano de obra, órdenes de servicio, subcontratos, compras directas de un área, caja y otros. |
| `gasto_operativo.area` | Supervisión de Producción, Maestranza y Acabados; Mantenimiento | Solo su área (`usuarios.area_id`) y solo herramientas e insumos (`MATERIALES`) y órdenes de servicio (`SERVICIOS`), con su monto. Sin área en la cuenta, la base lo rechaza. |

Lo que tiene que saber quien cruce permisos:

- **El supervisor ve aquí montos de OS que `ver_ordenes_servicio` le esconde**
  (migración `20261015141000`) y el costo de lo que salió para su área. Es a
  propósito: el plan aprobado dice «cada supervisor, su área». La lista de lo
  que ve es de lo permitido, no de lo prohibido: un grupo nuevo que reciba área
  no le aparece solo.
- La función es `security definer` y exige el permiso dentro; el cálculo
  (`gasto_operativo_lineas_calculado`) está revocado a `authenticated`.
- En el menú: Gerencia en su grupo de consulta «Contabilidad», después de Gastos
  del mes; Administración en «Administración»; el supervisor después de
  Requerimientos; Mantenimiento al final de su grupo «Mantenimiento».

## Los resultados de Metal Work

Desde la migración `20261128130000` (plan del gasto operativo, entrega 3; DKS,
2026-11-27/28). `/resultados` lee `public.resultados_metal_work(desde, hasta)`
por día, mes o año: cada código interno facturado con su ingreso sin IGV en
soles, la parte de su costo que le toca por lo facturado y su ganancia; y el
total de Metal Work menos el gasto operativo, el de oficina y lo que no se
repartió a ninguna unidad.

| Permiso | Quién lo tiene | Qué ve |
| --- | --- | --- |
| `resultados.ver` | Gerencia, Contabilidad | Todo el reporte, en lectura. |

Lo que tiene que saber quien cruce permisos:

- **Contabilidad ve aquí el costo de cada código, que sin `costos.ver` no ve
  en el costeo.** Es a propósito: la decisión E del plan dice que el reporte
  lo leen Gerencia y Contabilidad. El enlace del código al costeo solo sale a
  quien tiene `codigos_internos.ver`.
- Contabilidad tampoco tiene `gasto_operativo.ver`: ve el total del gasto
  operativo por área, pero no el enlace a su detalle.
- La función es `security definer` y exige el permiso dentro; el cálculo de las
  facturas (`resultados_facturas_calculado`) está revocado a `authenticated`.
- En el menú: Gerencia en «Principal», después de Códigos internos;
  Contabilidad al principio de «Consultas». En el catálogo, en Contabilidad,
  después de Tipo de cambio.

## Control de activos

Desde la migración `20261213100000` (observaciones de Administración, entrega 5;
DKS, 2026-12: pedidos 18 a 21 y decisión D8). `/activos` lleva los vehículos y
equipos de la empresa con su placa, modelo y VIN, su SOAT y su seguro con la
vigencia, los pagos con su comprobante y la venta o el traspaso con los
documentos notariales. El reporte (`/activos/reporte`) da los movimientos del
día, la semana, el mes o el año en Excel o PDF.

| Permiso | Quién lo tiene | Qué hace |
| --- | --- | --- |
| `activos.gestionar` | Administración | Da de alta y corrige el activo, carga el SOAT y el seguro, registra la venta o el traspaso, adjunta los documentos, lo da de baja y lo reactiva. Anula con motivo. |
| `activos.pagar` | Tesorería | Registra y anula cada pago (SOAT, seguro, notaría, impuestos) y el cobro de una venta, con su comprobante. Desde la migración `20270104100000` lo pagado de una póliza no pasa de su prima (si va en su moneda), la que un pago dejó pagada no recibe otro, y la cuota de antes no se anula mientras siga vigente ese pago. Desde la `20270104300000` pide la cuenta de la que salió o a la que entró (con `tesoreria.caja`) y deja su movimiento en la caja diaria. |
| `activos.ver` | Tesorería, Contabilidad, Gerencia | Consulta todo: activos, pólizas, pagos, documentos notariales y el reporte. |
| `activos.vencimientos` | Administración, Gerencia | Recibe el aviso del SOAT o el seguro a los 30, 15 y 7 días y al vencer (`revisar_activos`, pg_cron, 7:05 de Lima, día laborable). |

Lo que tiene que saber quien cruce permisos:

- Las tablas (`activos`, `activo_polizas`, `activo_transferencias`,
  `activo_documentos`, `activo_pagos`) solo tienen `grant select`: toda
  escritura pasa por funciones `security definer` que exigen el permiso dentro
  (`activos_exigir`). Leer pide cualquiera de los tres permisos de la pantalla.
- Nada numerado ni pagado se borra: la póliza, la transferencia, el documento y
  el pago se anulan con motivo, quién y cuándo; el activo se da de baja con
  motivo y se reactiva.
- Cargar una póliza avisa a Tesorería (`activos.pagar`); registrar una venta o
  un traspaso avisa a quien tiene `activos.ver`.
- El bucket `activos` es privado: sube Administración (pólizas y documentos) y
  Tesorería (comprobantes); un archivo se lee si quien mira ve la fila que lo
  nombra, o si lo subió él; se quita solo el suyo que ninguna fila nombra
  (`archivo_de_activo_anotado`).
- En el menú: Administración en su grupo, después de Subcontratos; Tesorería
  después de Gastos del mes; Contabilidad en «Consultas», antes de Tipo de
  cambio; Gerencia en su grupo de consulta «Administración», con Subcontratos y
  Trámites. En el catálogo, en Administración.

## Entre áreas: las reglas y los pendientes

Desde la migración `20261220100000` (plan «áreas conectadas pero
independientes», entrega 1; StudioGRCI, 2026-12-16). `/entre-areas` junta lo
que cada documento espera de cada área, con sus días, y lo que queda debiendo
un área cuando otra sigue sin esperarla. Esta entrega no cambia ningún candado:
las 38 reglas (`reglas_entre_areas`) nacen en FRENA, que es lo que la base hace
hoy, y ninguna gobierna todavía el suyo. Las primeras que lo gobiernan son las
tres de la OT, desde la `20261221100000` (ver «La OT avanza sola: el estado, el
inicio y el acta»), y la 18 y la 28 de compras, desde la `20261225100000` (ver
«Compras y pagos sin esperar: recibir y aprobar»).

| Permiso | Quién lo tiene | Qué ve |
| --- | --- | --- |
| `entre_areas.ver` | Gerencia | El tablero de todos los responsables (el área, el puesto o el proveedor que debe el paso), el registro de pendientes entero, el historial de cada regla y lo que la bitácora guarda de los dos. En consulta: nada se resuelve desde ahí. |
| Ninguno | Toda cuenta activa | Su parte, en la misma dirección: «Te toca» (los pendientes cuyo paso debe su puesto, desde que el documento sigue) y «Hiciste seguir» (los que su cuenta hizo avanzar y otra área todavía debe). La recorta la política de `pendientes_entre_areas`: el puesto que debe el paso lee el pendiente abierto y el cerrado, no el motivo que alguien dio y todavía no usó, o no llegó a usar, que no dejó nada a su nombre. |

Lo que tiene que saber quien cruce permisos:

- **A quién le toca un pendiente lo dice `entre_areas_me_toca(permiso)`**, y es
  una sola definición para la política de lectura, la cuenta de «Te toca»
  (`pendientes_entre_areas_de_mi_puesto`), la lista
  (`pendientes_entre_areas_que_me_tocan`) y la pantalla, que no lo recalcula
  con los permisos de la sesión. Es tener el permiso del paso que falta
  (`permiso_que_debe`), con la misma salvedad que los avisos
  (`avisar_a_permiso`): `compras.crear` de Administración es solo para la OC de
  su RQA, así que lo que debe Logística no le toca a Administración, ni lo ve.
  El check 580 cruza, cuenta por cuenta, a quién le llegó el aviso con a quién
  le toca.
- El tablero de Gerencia no abre datos nuevos: cada fuente (cotizaciones,
  compras, requerimientos, planos, servicios, averías, reportes diarios, OT) se
  lee con el permiso de su propia pantalla, y la que quien mira no puede leer
  no sale.
- «Abrir» se ofrece solo si la pantalla del documento está en el menú de quien
  mira (`estaEnElMenu`, en `src/lib/navegacion.ts`): el mismo documento se abre
  en pantallas distintas según el puesto, y un enlace a la de otro terminaría
  en «Sin permiso».
- **Las reglas las lee toda cuenta activa** (toda pantalla con un candado
  necesita saber en qué modo está) y las cambia solo el administrador del
  sistema, con `cambiar_regla_entre_areas`, con motivo e historial
  (`reglas_entre_areas_cambios`, que leen Gerencia y el administrador), y solo
  la que ya gobierna su candado (`gobernada`): cambiar la otra no cambiaría lo
  que hace el sistema. Gerencia las consulta y no las cambia (decisión 6 del
  plan). La regla que puede dejar un pendiente dice a qué permiso le queda
  (`permiso_que_debe`) y cuál es el paso (`paso`); las pone la entrega que
  conecta el candado.
- **El registro de pendientes no se escribe a mano**: `authenticated` no tiene
  `insert`, `update` ni `delete`. Lo escriben `entre_areas_seguir` (quien
  espera dice por qué sigue; la llama la pantalla), `entre_areas_deja_seguir`
  (el candado, donde antes frenaba) y `entre_areas_cerrar` (el paso que
  faltaba); las dos últimas son internas y están revocadas a `authenticated`.
  Reglas, historial y pendientes no se borran ni se vacían (`delete` y
  `truncate`), tampoco por fuera de la aplicación.
- **Cada puesto hace seguir solo lo suyo.** `entre_areas_seguir` la puede
  llamar cualquier cuenta, así que el permiso lo exige ella: el del paso que
  se queda esperando (`permiso_que_espera` de la regla, que pone la entrega
  que conecta el candado), sobre el tipo de documento de la regla
  (`documento_tipo`) y solo si el documento existe (`documento_tabla`) y es de
  los que ve quien llama. Tener el permiso del paso no alcanza: la función
  corre como dueña, por encima del RLS, así que la regla nombra una función
  (`funcion_que_ve`, que recibe el id y contesta sí o no con `usuario_actual()`
  y los permisos) y `cambiar_regla_entre_areas` no deja pasar a AVISA ni a
  ESPERA la regla que pide motivo sin ella. El documento que no existe y el que
  no se ve reciben el mismo mensaje, para no decir si existe a quien no lo ve.
  Cada cuenta tiene su propio motivo sin usar: ninguna escribe encima del de
  otra. Si el documento ya había seguido, la función lo contesta (`ya_seguia`)
  y el motivo nuevo no se guarda: vale el de entonces. Quien no registra ese
  paso recibe «Tu puesto no registra este paso».
- **La bitácora no abre lo que la tabla tapa.** `pendientes_entre_areas` y
  `reglas_entre_areas_cambios` están auditadas, y la auditoría copia la fila
  entera (el motivo, quién siguió, por qué cambió una regla). `audit_log`
  lleva la política restrictiva `entre_areas_con_su_permiso`: esas filas las
  lee el administrador o quien tiene `entre_areas.ver`, no todo el que tiene
  `auditoria.ver` (Supervisión General la tiene y no ve el tablero).
- El aviso del pendiente le llega a quien tiene el permiso del paso, menos a
  quien siguió. Dice primero el paso, después quién siguió (su puesto) y por
  qué, y abre `/entre-areas`. Cuando el área hace su paso, el pendiente se
  cierra y su aviso queda leído para todos (`entre_areas_cerrar`): nadie
  encuentra en la campana algo que ya no espera.
- En el menú: Gerencia en «Principal», después de Resultados. Los demás puestos
  no la llevan en su menú: llegan por la fila de «Te toca» de su Dashboard y
  por el aviso de la campana. En el catálogo, en «Principal».
- **Lo que falta para cerrar un costeo** (entrega 6C, migración
  `20261230100000`): la regla 38 (`COSTEO_COMPLETO_PARA_CERRAR`) sigue en
  «Frena», pero el tablero muestra antes, en cada unidad con su OT terminada,
  entregada o facturada y el costeo sin cerrar, una fila «Cierre del costeo»
  en la tarjeta del área que debe algo (Logística, Recursos Humanos,
  Contabilidad o Administración), dicho como lo que esa área hace. La lista
  sale de `costeo_lo_que_falta_calculado`, que llaman el cierre
  (`cerrar_costeo_codigo`, que se niega con el mismo mensaje de siempre) y el
  tablero (`costeos_por_cerrar`); la primera no la llama nadie desde fuera, la
  segunda la lee solo `codigos_internos.cerrar` (Gerencia): lo que calcula
  adentro pide ver los costos, así que `entre_areas.ver` solo no alcanza y se
  le dice. Lo que todavía no es de ningún área («que termine el mes», y los
  pagos de la oficina del mes en curso, que se pagan al terminar) frena el
  cierre pero no va a nombre de nadie: cada fila del código dice «Aparte, el
  cierre espera que termine el mes». Los pagos de la oficina y la planilla de
  taller esperan desde que terminó su mes, no desde la OT. La garantía y el
  mantenimiento se costean por su OT y no salen; tampoco la unidad con una
  reparación o repotenciación que sigue en el taller, porque su costeo todavía
  crece. El detalle del código y «Por decidir» todavía calculan lo mismo en la
  aplicación (`faltaParaCerrar`), con el mismo trato del mes en curso.
  Las áreas que deben el paso no lo ven aquí: lo suyo lo tienen en su propia
  pantalla (Logística, en Compras › Valorización). Check 589.
- **Las reglas a la vista** (entrega 7, migración `20261230200000`):
  `/configuracion/reglas-entre-areas` muestra cada regla con su modo de hoy,
  sus días de espera, lo aprobado en el plan y su historial. La abre quien
  tiene `entre_areas.ver` (Gerencia, que llega con «Las reglas» de «Entre
  áreas») y el administrador, que la tiene en Configuración y es el único con
  «Cambiar modo» (decisión 6): la acción lo exige al principio y
  `cambiar_regla_entre_areas` lo vuelve a exigir con `es_admin()`. El botón
  sale solo en las reglas que ya gobiernan su candado; el motivo, de 10 a 500
  letras, queda en `reglas_entre_areas_cambios` con «Administrador del
  sistema». Una persona la pone solo en «Frena» o en su modo aprobado: para
  esos dos se prepararon su candado y sus pantallas. Lo rechazan la ventana,
  la acción y la base (`trg_reglas_entre_areas_modo_frena_o_aprobado`); una
  entrega del sistema, sin sesión, sigue libre. Check 590 y sonda
  `probar-reglas-a-la-vista.mjs`.

## La OT avanza sola: el estado, el inicio y el acta

Desde la migración `20261221100000` (plan «áreas conectadas pero
independientes», entrega 2; StudioGRCI, 2026-12-16, decisión 4). Tres reglas de
«Entre áreas» pasan a gobernar su candado y quedan quitadas (SE_QUITA): la 7
(`PERMISO_PARA_EL_ESTADO_DE_LA_OT`), la 8 (`ETAPAS_Y_FECHAS_PARA_INICIAR_LA_OT`)
y la 33 (`PERMISO_PARA_EL_ACTA_DE_CONFORMIDAD`). Si el administrador del sistema
vuelve una a FRENA, ese candado queda como estaba antes de esta entrega.

| Qué | Antes | Con su regla quitada |
| --- | --- | --- |
| Pasar la OT a «En proceso» y a «Terminada» (regla 7) | `ordenes.cambiar_estado`: Jefe de Producción y Jefe de Taller, puestos sin cuenta | Lo hace el sistema con lo que cada área registra (`ot_poner_al_dia_su_estado`): el primer registro del taller la inicia y, desde la `20270101100000`, la termina que Maestranza, Producción y Acabados cierren su etapa con el avance en 100 % (antes bastaba el 100 %; ver «Cuándo termina la OT y sale su vehículo»); la garantía y el mantenimiento, cuando Administración da por terminado el trabajo. No pide el permiso de nadie, y vale de vuelta si ese registro se anula o se corrige. Los botones de siempre siguen para quien tiene el permiso. |
| Iniciar la OT con plan de etapas (regla 8) | Etapas de Diseño con las fechas de Administración | No las pide. |
| Registrar el acta de conformidad, avisar a portería y dejar la constancia de la salida física (regla 33) | `ordenes.entregar`: Jefe de Taller | `ordenes.entregar` lo tiene también Administración. |
| Anular el acta mal registrada, con su motivo (desde la `20270120100000`) | Nadie: ni el administrador | `ordenes.entregar`, el mismo que la registra, mientras la OT no esté facturada (`anular_acta_de_conformidad`). |
| Pasar la OT a «Entregada» | Solo con el acta | Con el acta, o con la salida del vehículo, sin esperar el acta: la que registra en «Ingreso y salida de vehículos» quien tiene `vehiculos.registrar` (Requerimientos), siempre que no sea al arenado. |
| Marcar la OT «Facturada» | `ordenes.editar` o `ordenes.cambiar_estado` | El mismo permiso, y además la base pide el acta (`trg_ot_sin_acta_no_se_factura`): la OT que entregó la salida del vehículo no se factura hasta tenerla. Esto vale con las reglas en cualquier modo. |

Lo que tiene que saber quien cruce permisos:

- **`ordenes.entregar` de Administración sigue a la regla 33**
  (`fn_reglas_de_la_ot_cambian_de_modo`): quitada, lo tiene; en FRENA, lo pierde
  y el acta vuelve a ser solo del Jefe de Taller. Todo lo que ese permiso abre
  pide el mismo: la política del acta (`crear_ot_entregas`), las acciones
  (`registrarEntrega`, `registrarSalidaFisica`, `confirmarSalida`), las
  funciones (`confirmar_salida_porteria`, `registrar_salida_fisica`) y el
  pendiente «espera el acta de entrega». La acción y la política no se separan.
- **El acta mal registrada la anula quien la registra, y se registra otra**
  (decisión del 2026-12-23, migración `20270120100000`). Es un documento
  numerado: no se corrige ni se borra, conserva su número y su motivo, y queda
  a la vista de quien ve la OT, en la pestaña «Entrega» y en el expediente.
  Gerencia (`ordenes.aprobar`) recibe el aviso y no tiene el botón. La acción
  (`anularActa`) y la función piden lo mismo, `ordenes.entregar`; con la regla
  33 en FRENA, Administración lo pierde junto con el acta. Facturada la OT, ya
  no se anula. Cómo queda la OT lo dice el registro de vehículos: si la unidad
  salió, sigue «Entregada» y espera el acta correcta, que conserva la fecha, el
  aviso a portería y la constancia (menos la constancia que quien anula diga que
  también está mal); si sigue en la planta, vuelve a «Terminada»; y si ningún
  vehículo entró por esa OT, lo dice quien anula. La garantía y el
  mantenimiento, con la regla 7 quitada, no esperan otra acta. Toda lectura del
  acta mira la vigente (`anulada_en is null`).
- **La liberación de Tesorería no cambia** (regla 34, que sigue en FRENA: es
  plata). El acta, también la que llega con la unidad ya afuera, pide la
  liberación (`fn_entrega_exige_liberacion`), que da quien tiene
  `tesoreria.liberar`.
- **El cambio que da el sistema no lo puede pedir una sesión.** La base lo
  reconoce por una marca de la transacción y porque no corre como
  `authenticated`, `anon` ni `service_role`; los dos pasos de vuelta («En
  proceso» a «Aprobada», «Entregada» a «Terminada») son solo suyos. Aprobar,
  pausar, anular y marcar facturada lo sigue decidiendo cada puesto con su
  permiso.
- **De dónde salió el estado lo anota el sistema** (`estado_segun`,
  `estado_segun_detalle`, `estado_desde` en `ordenes_trabajo`): escribirlo a
  mano se rechaza. Lo lee quien lee la OT, y la cabecera de la OT lo dice.
- **En «Te toca»**, «espera la liberación de Tesorería» (`tesoreria.liberar`) y
  «espera el acta de entrega» (`ordenes.entregar`) cuentan también la OT cuyo
  vehículo ya salió de la planta y sigue sin acta, y llevan a la lista de órdenes con el
  filtro «Falta el acta» (`/ordenes?acta=falta`), que se ofrece a quien tiene
  uno de esos dos permisos. «Entregada sin facturar» (`ordenes.editar`) deja de
  contar la que no tiene acta. Las tres leen el acta con `ordenes.ver`
  (`ver_ot_entregas`), que tienen todos los puestos con esos permisos.
- **En «Entre áreas»**, la OT aprobada o programada ya no espera a quien tiene
  `ordenes.cambiar_estado`: espera el primer registro del taller (Supervisión).
  La terminada, y la que ya salió sin acta, esperan primero a Tesorería
  mientras falte la liberación (`tesoreria.liberar`), porque sin ella la base
  no acepta el acta; ya liberadas, a quien tiene `ordenes.entregar` con cuenta
  activa. Con la regla 7 otra vez en FRENA, el tablero vuelve a nombrar a quien
  la pasa a «En proceso».
- **La garantía y el mantenimiento solo cambian de estado.** Su vehículo sale
  por su propio camino: Administración da por terminado el trabajo y la salida
  se registra en «Ingreso y salida de vehículos». La OT de esos dos tipos pasa
  a «Terminada» y a «Entregada» con esos registros y no le pide a nadie la
  liberación de la OT, ni el acta, ni la factura: no manda esos avisos, no
  entra en las tres cuentas de «Te toca» ni en el filtro «Falta el acta», no
  lleva la marca «Sin acta» y, ya terminada o entregada, tampoco sale en
  «Entre áreas» (sin empezar espera su primer registro, como toda OT). El acta
  se puede registrar igual, con el mismo permiso (`ordenes.entregar`) y con la
  liberación de Tesorería por delante. Para marcarla «Facturada» la base pide
  el acta, como a toda OT. Todo esto vale mientras la regla 7 esté quitada: si
  el administrador del sistema la vuelve a «Frena», el estado de la garantía y
  del mantenimiento lo cambia otra vez una persona, y su OT vuelve a pedir la
  liberación, el acta y la factura como todas.
- **El aviso ámbar de la OT entregada sin acta, solo a quien tiene un paso.**
  Lo recibe quien registra el acta (`ordenes.entregar`), quien marca la OT
  facturada (`ordenes.editar`, `ordenes.cambiar_estado`) y quien libera la
  salida (`tesoreria.liberar`) mientras la liberación falte. Ya liberada, a
  Tesorería y a Gerencia (que también tiene `tesoreria.liberar`) se lo dice la
  línea del estado, sin color, como a los que solo consultan; y esa línea dice
  primero la liberación si todavía falta.
- **La OT reabierta la vuelve a cerrar una persona.** El sistema no toca la
  que alguien devolvió de «Terminada» o de «Control de calidad» a «En
  proceso» (`estado_segun` REABIERTA): la termina otra vez quien tiene
  `ordenes.cambiar_estado`. Si esa OT no se lleva por sus etapas propias
  (`ot_como_se_lleva`: la lleva el avance de su código, o es una garantía o un
  mantenimiento), sus etapas abiertas no detienen ese cierre, igual que no
  detuvieron al sistema la primera vez. A quien no ve la unidad de la OT le
  vale la regla de siempre: con etapas abiertas no la cierra.
- **El acta queda sellada, mande lo que mande la regla 33.** `authenticated` ya
  no tiene `update` sobre `ot_entregas` (se quitó también su política), y al
  registrarla escribe solo las columnas del formulario (`orden_id`,
  `recibe_nombre`, `recibe_documento`, `recibe_cargo`, `garantia_meses`,
  `conforme`, `observaciones`): el número, la fecha y quién la registró los
  pone la base. El aviso a portería se escribe solo por
  `confirmar_salida_porteria`.
- **Cuándo salió la unidad lo lee quien ve la OT.** El registro de ingreso y
  salida de vehículos lo siguen leyendo solo `vehiculos.ver` y
  `vehiculos.registrar`. Pero la tarjeta «Salida de la unidad» y el expediente
  necesitan saber si la unidad de esa OT ya salió, y eso lo da
  `ot_salida_del_vehiculo(orden)`: una fila con el momento de la salida, y solo
  a quien pasa `puede_ver_orden` (Tesorería, por ejemplo, que no ve los
  vehículos). No entrega la placa, el conductor ni nada más del registro, y a
  quien no ve la OT no le entrega nada.
- **La marca «Sin acta» de la lista de órdenes** se le muestra a quien atiende
  la salida (`tesoreria.liberar` u `ordenes.entregar`), igual que el filtro
  «Falta el acta».
- **Si el sistema no logra mover una OT**, el registro del taller entra igual y
  el fallo queda anotado en `ot_estados_sin_poner_al_dia`, que no se lee por la
  API (sin política): al administrador del sistema le llega el aviso, y la
  revisión de cada hora lo vuelve a intentar.
- Comprobado con el rol de cada puesto en el check 581.

## Cuándo termina la OT y sale su vehículo

Desde la migración `20270101100000` (punto 01 de la supervisión del código y de la
base; StudioGRCI, 2026-12-23: «Al cerrar las tres áreas su etapa»). Sin permiso
nuevo: cada paso lo da el puesto que ya daba el parecido.

| Qué | Quién | Permiso (acción, función y política) |
| --- | --- | --- |
| La OT que se lleva por código pasa sola a «Terminada» cuando Maestranza, Producción y Acabados cerraron su etapa, no queda otra abierta y el avance está en 100 %. La regla es del código (`codigo_interno_terminado_el`), así que la sigue toda OT que se lleva por él. Límite de antes, sin resolver: si la unidad vuelve con otra OT y el mismo código, cuentan también las etapas que cerró el trabajo anterior | El sistema | Nadie lo pide. Si una etapa se reabre o entra una nueva, vuelve a «En proceso» mientras no se haya entregado |
| Marcar, con su motivo, el área que esa unidad no lleva, y quitar la marca | Recursos Humanos | `rrhh.tiempos_entrega_asignar`, el de repartir las etapas (`marcar_area_que_no_lleva`, `quitar_area_que_no_lleva`; `exigir_permiso_del_puesto`: el administrador del sistema no lo escribe). La lee quien lee las etapas del código. No se marca el área que ya tiene su etapa, ni la que tiene planos con porcentaje de la unidad: nadie lo completaría y la OT no terminaría nunca. Si después recibe una etapa, o un plano con su porcentaje, la marca se quita sola |
| Dar por terminada la OT cuyo código no tiene ninguna etapa; con menos del 100 % reportado, el motivo es obligatorio | Administración | `ordenes.editar`, el de dar por terminados la garantía y el mantenimiento (`dar_por_terminada_la_ot`). Queda en `ot_terminada_sin_etapas` con quién, cuándo y el avance de ese día; la tabla no se escribe por la API. Si el código recibe una etapa, el término queda deshecho y mandan ellas; quitarlas no lo devuelve |
| Deshacer ese término, con su motivo, mientras la OT no se haya entregado | Administración | `ordenes.editar` (`deshacer_el_termino_de_la_ot`). La fila no se borra: queda anotado quién lo deshizo y por qué |
| Pedir la revisión y marcar la salida del vehículo de fabricación | Requerimientos, sin cambio | `vehiculos.registrar`. Además del 100 %, no puede quedar una etapa abierta ni un área sin la suya. El código sin ninguna etapa sale como antes, con el 100 % reportado; o con menos, si Administración dio por terminada su OT y escribió por qué, como en la garantía y el mantenimiento |
| Que salga el vehículo de una OT que Gerencia anuló | Requerimientos, con el visto de Tesorería | Ya no se le pide el avance, salvo que su unidad tenga otra OT de fabricación por terminar. Tesorería lee en «Por cobrar» qué OT se anuló y lo cobrado de esa venta (`salidas_por_revisar_de_ot_anulada`, `tesoreria.liberar`; los montos, solo quien ve las cotizaciones aprobadas) |
| Leer qué OT de un código sin etapas dio ya por terminada Administración: la pantalla lo dice antes de darle la primera, porque vuelve a abrirla | Recursos Humanos, y el supervisor que arma la etapa de su área | El de leer las etapas del código (`ot_terminadas_sin_etapas_del_codigo`) |

Avisos que manda, en la campana de cada puesto (`ot_avisar_lo_que_falta_cerrar`,
una sola vez cada uno, con el avance en 100 % y la OT sin terminar): a la
Supervisión del área, «Falta cerrar la etapa …»; a Recursos Humanos, «Falta una
etapa en …», si a una de las tres áreas le falta la suya; y a Administración, «La
OT … no termina sola», si el código no tiene etapas. Cuando Administración la da
por terminada con el vehículo en la planta, a Requerimientos, «La OT … está
terminada», como con la garantía. Y si después el código recibe su primera etapa,
a Administración, «La OT … ya no está terminada».

Checks 610, 611 y 612; sonda `probar-la-ot-termina-de-verdad.mjs`.

## Compras y pagos sin esperar: recibir y aprobar

Desde la migración `20261225100000` (plan «áreas conectadas pero
independientes», entrega 3; StudioGRCI, 2026-12-16, decisiones 1 y 3). Dos
reglas de «Entre áreas» pasan a gobernar su candado y quedan en AVISA: la 18
(`ENTREGA_MARCADA_PARA_RECIBIR_LA_COMPRA`) y la 28
(`CUENTA_BANCARIA_PARA_APROBAR`). La 24 (`FACTURA_REGISTRADA_PARA_PAGAR`,
Tesorería paga a cuenta la OC con factura) quedó en FRENA y sin gobernar en
esa entrega; se gobierna en la suya, la 24A (sección siguiente).

| Qué | Antes | Con su regla en «Avisa» |
| --- | --- | --- |
| Recibir una compra que Logística no marcó como entregada (regla 18), en el Control de compras de Almacén | No se podía: «Logística debe marcar la entrega…» | `almacen.recibir` (Almacén), con un motivo corto: la OC aprobada, o la que no pedía aprobación, y sin el conductor en camino. La entrega queda hecha por quien recibe; si esperaba recojo, sale de la lista del conductor y él recibe el aviso. Lo que llega después de la misma OC entra sin otro motivo. |
| Dar por revisada esa recepción (regla 18), en Órdenes de compra | — | `compras.crear` de Logística (`entre_areas_me_toca`): cierra su pendiente. Almacén, Administración, Tesorería y Gerencia no. Gerencia ve la nota. |
| Aprobar una OS cuyo proveedor no tiene cuenta bancaria activa (regla 28), en Aprobación de compras | No se podía | Quien aprueba compras y además tiene `compras.configurar_aprobacion` (Gerencia), con un motivo. El pendiente le queda a Logística (`compras.crear`) y se cierra solo al registrar una cuenta activa del proveedor. Tesorería sigue sin pagar al proveedor sin ella. |

Lo que tiene que saber quien cruce permisos:
- La regla 28 la sigue `compras.configurar_aprobacion`, no cualquier puesto
  que Gerencia nombre como aprobador (`es_aprobador_compras`): ese puesto ve el
  aviso de «Frena» en la OS sin cuenta.
- Comprobado con el rol de cada puesto en el check 582.

## El pago a cuenta por el RUC del proveedor (regla 24)

Desde la migración `20270112100000` (plan «áreas conectadas pero
independientes», entrega 24A; StudioGRCI, 2026-12-23, plan de la regla 24 con
sus recomendaciones). La regla 24 (`FACTURA_REGISTRADA_PARA_PAGAR`) gobierna su
candado y queda en AVISA.

| Qué | Antes | Con la regla en «Avisa» |
| --- | --- | --- |
| Pagar a cuenta una OC con factura aprobada, en Por pagar de Tesorería | No se podía: se pagaba por su factura, cuando Contabilidad la registraba | `tesoreria.registrar_pagos` (Tesorería), con su voucher y un motivo corto, y solo la OC de contado de un proveedor con RUC en el padrón. La de crédito se paga por su factura, a su plazo. El pendiente le queda a Contabilidad (`adquisiciones.registrar`). |
| Descontar lo pagado a cuenta de la factura | — | Nadie a mano: la base lo aplica sola al pagar a cuenta, al registrar, corregir o anular la factura, al anular un pago propio de la factura y cuando Gerencia aprueba, rechaza o anula la OC de la factura. Lo toma cualquier factura de compra registrada del mismo RUC y la misma moneda, con OC, sin OC o enlazada a otra OC del proveedor (no la de una OC con boleta, ni la parcial de varias OC, ni la de una OC que traba su pago: por aprobar, rechazada o anulada). |
| Pagar en «Facturas por pagar» la factura de un RUC con algo pagado a cuenta sin descontar | Se pagaba entera | No entra: la plata saldría dos veces. Con el descuento automático no debería pasar (las entradas de arriba lo vuelven a repartir); si pasa, se avisa al administrador. |

Lo que tiene que saber quien cruce permisos:
- El pendiente de Contabilidad se cierra cuando lo pagado a cuenta queda tomado
  entero, por la factura de su OC o por otra del mismo RUC, y se vuelve a abrir
  si lo tomado se suelta (la factura se anula, cambia de RUC o de OC, o su OC
  deja de estar aprobada): queda el cierre de antes como estaba, se abre uno
  nuevo (con la fecha en que siguió Tesorería) y a toda cuenta con
  `adquisiciones.registrar` le llega un aviso que dice por qué volvió, también
  a quien hizo el cambio. Con la regla quitada no se vuelve a abrir. Si la
  factura de una OC con su propio pago a cuenta tomaba lo pagado a cuenta de
  otra OC del RUC, pasa a tomar el de su OC por el mismo monto: corregida de la
  OC A a la B, toma lo de la B, y lo de la A queda a cuenta con su pendiente
  abierto. Lo que el pago de una OC ya descontó de una factura ajena se queda
  ahí.
- Las funciones nuevas (`facturas_a_cuenta_del_ruc`, `compras_a_cuenta_del_ruc`,
  `compra_a_cuenta_viva`, `anticipo_sin_descontar_del_ruc`,
  `pago_a_cuenta_reabre_el_pendiente`) son internas: nadie
  las llama por la API. El reparto del RUC mira solo las OC con algo por
  repartir: la ya repartida queda como está. Lo que una factura ya tomó se
  queda en ella; lo nuevo va primero a las facturas de su OC y después a las
  demás del RUC.
- Comprobado con el rol de cada puesto en los checks 582 y 594.

Desde la migración `20270127100000` (entrega 24B) las pantallas leen tres
funciones nuevas, de solo lectura y con su permiso dentro:

| Función | Quién la lee | Para qué |
| --- | --- | --- |
| `facturas_que_toman_el_pago_a_cuenta(oc)` | `tesoreria.registrar_pagos` y `adquisiciones.ver`, los dos (Tesorería) | La ventana «Pagar a cuenta» nombra, antes de pagar, las facturas del proveedor que tomarían el pago, en el orden del reparto. |
| `anticipos_sin_descontar()` | `adquisiciones.ver` (Contabilidad, Tesorería, Gerencia y Logística, `COMPRADOR`) | Lo pagado a cuenta que ninguna factura tomó: el pendiente de Contabilidad y lo que descuenta la factura que registre. |
| `lo_que_falta_pagar_de_las_compras(ocs)` | `tesoreria.registrar_pagos` o `tesoreria.ver_documentos` (Tesorería, Gerencia, Costos), el mismo de la lista de Por pagar | Lo que falta pagar de cada OC a cuenta sin el tope del pago a cuenta: la misma cifra para todos los que leen la lista. |

Costos, que tiene `tesoreria.ver_documentos` pero no `adquisiciones.ver`, no
lee las dos primeras: tampoco lee las facturas ni sus pagos en las tablas. La
tercera le da solo la cifra de cada OC, que ya ve en la lista. Comprobado con el
rol de cada puesto en el check 595.

## Personal por confirmar: Portería y el reporte diario sin esperar

Desde la migración `20261227500000` (plan «áreas conectadas pero
independientes», entrega 5A; StudioGRCI, 2026-12-16, decisión 5). Dos reglas de
«Entre áreas» pasan a gobernar su candado y quedan en AVISA: la 30
(`PERSONA_REGISTRADA_PARA_LA_ASISTENCIA`) y la 11
(`FICHA_DE_TALLER_PARA_EL_REPORTE_DIARIO`). Lo provisional no entra a planilla
ni a costos hasta que RR. HH. lo confirme.

| Qué | Quién | Cómo |
| --- | --- | --- |
| Marcar a alguien que no tiene ficha (regla 30), en `/rrhh/asistencia` | `asistencia.marcar` (Portería) | La marca queda «por confirmar», con nombre, DNI si lo da y área; no va a la asistencia ni a la tardanza. |
| Poner en el reporte diario a alguien sin ficha de taller (regla 11), en `/reportes-diarios/nuevo` | `reporte_diario.registrar` (Supervisión) | Sus horas quedan «por confirmar»; no van al tareo ni al costo del código. La supervisión ve solo a quien sigue pendiente. |
| Confirmar con una ficha o descartar con motivo, en `/rrhh/personal#por-confirmar` | `rrhh.personal` (RR. HH.) | Al confirmar, las marcas pasan a su asistencia y las horas a su tareo con su costo; lo que no pasa queda anotado con su motivo. Descartar no borra nada. |
| Consultar esa bandeja | `asistencia.ver` (Gerencia, Administración) | La ve sin botones. Ve las horas y fechas por confirmar aunque no tenga `reporte_diario.ver` (Administración): es lo que espera a la planilla, sin el detalle del reporte. |

Con su regla en FRENA, Portería y la supervisión vuelven a lo de antes: sin
ficha no se marca ni se reporta. Lo comprueban el check 584 y
`herramientas/banco/probar-personal-por-confirmar.mjs`.

## El cronograma sin esperar: el área arma su etapa

Desde la migración `20261228100000` (plan «áreas conectadas pero
independientes», entrega 5B; StudioGRCI, 2026-12-16, decisiones 1 y 5). Dos
reglas de «Entre áreas» pasan a gobernar su candado y quedan en AVISA: la 9
(`ETAPA_DEL_AREA_ARMADA_POR_RRHH`) y la 10 (`PLAZO_DEL_AREA_PARA_LA_ACTIVIDAD`).
El paso que falta en las dos es de `rrhh.tiempos_entrega_asignar`.

| Qué | Quién | Cómo |
| --- | --- | --- |
| Armar la etapa de su área en un código que RR. HH. todavía no repartió (regla 9), en `/planos` | `codigos_internos.area` (Supervisión), solo para su área | Queda «por confirmar por RR. HH.», con su plazo. El código tiene que existir en Unidades. Ya puede armar su cronograma debajo. |
| Guardar una actividad que sale del plazo del área (regla 10), en `/planos` | `codigos_internos.area` (Supervisión) | Entra marcada «Fuera del plazo del área»; a RR. HH. le llega el aviso. |
| Confirmar la etapa armada por el área, o corregirla y quedar confirmada, en `/rrhh/tiempos-de-entrega/codigo` | `rrhh.tiempos_entrega_asignar` (RR. HH.) | Si el supervisor la cambió mientras la mirabas, no confirma y lo dice. Al área le llega el aviso. |
| Ampliar el plazo, o no ampliarlo con motivo | `rrhh.tiempos_entrega_asignar` (RR. HH.) | Ampliar cierra el pendiente solo; «No ampliar» lo cierra con su motivo y avisa al área, que corrige sus fechas. Ampliar (o correr) una etapa por confirmar no la confirma. |
| Consultar lo por confirmar y lo fuera del plazo | quien ve las etapas (`puede_ver_codigos_de_diseno` o `rrhh.tiempos_entrega`: Gerencia, Diseño) | Lo ve sin botones. |

La etapa por confirmar no cuenta en el término del código hasta que RR. HH. la
confirme: con una fecha que nadie revisó no sale el aviso de que el código pasa
la entrega. Confirmada, ya no vuelve a manos del área.

Con su regla en FRENA, vuelve lo de antes: sin etapa de RR. HH. el área no arma
nada, y la actividad fuera del plazo no entra. Lo comprueban el check 585,
`herramientas/banco/probar-etapa-por-confirmar.mjs` y
`probar-cronograma-del-area.mjs`.

## El vehículo y la avería sin esperar

Desde la migración `20261229500000` (plan «áreas conectadas pero
independientes», entrega 5C; StudioGRCI, 2026-12-16, decisiones 1 y 5). Dos
reglas de «Entre áreas» pasan a gobernar su candado y quedan en AVISA: la 14
(`OT_VIGENTE_PARA_EL_INGRESO_DEL_VEHICULO`) y la 35
(`EQUIPO_EN_EL_PADRON_PARA_LA_AVERIA`). El paso que falta es de
`ordenes.crear` (Administración) en la 14 y de `averias.atender`
(Mantenimiento) en la 35.

| Qué | Quién | Cómo |
| --- | --- | --- |
| Registrar el ingreso a fabricación de un vehículo sin código interno ni OT (regla 14), en `/vehiculos` | `vehiculos.registrar` (Requerimientos) | Basta la placa o el chasis. Entra «OT por enlazar» y a Administración le llega el aviso. Si esa placa o ese chasis ya es de una unidad con su código, o de una OT de mantenimiento o garantía, la base lo rechaza y dice con qué entrar. |
| Enlazar el ingreso con su OT, en `/vehiculos` y en su ficha | `ordenes.crear` (Administración) | Solo códigos con una OT de fabricación en el taller (ni anulada, ni terminada, ni entregada, ni facturada). Si la unidad de la OT ya tiene esa placa o ese chasis (en Clientes), se enlaza sola al cargarla o al dársela; la que nace de una cotización no la tiene, así que lo común es enlazarlo a mano. No se ofrece ni se acepta una unidad con otra placa u otro chasis. El pendiente se cierra y a Requerimientos le llega el aviso. |
| Reportar una avería de un equipo que no está en el padrón (regla 35), en `/averias` | ninguno: cualquier cuenta activa (`averias_reportar`) | Lo escribe con su área: entra «Equipo por confirmar» y a Mantenimiento y al responsable del área les llega el aviso. |
| Confirmar el equipo de la avería, en `/averias/[id]` | `averias.atender` (Mantenimiento) | Elige el equipo del padrón; recién entonces puede atenderla. Si el equipo es de otra área, la avería pasa a esa área y su responsable recibe el aviso. |
| Consultar lo por enlazar y lo por confirmar | quien ve los vehículos o las averías (Gerencia) | Lo ve sin botones. |

El vehículo por enlazar no sale de la planta hasta tener su OT: sin ella no se
sabe qué trabajo debe terminar. El equipo por confirmar no entra al padrón ni
para el equipo hasta que Mantenimiento lo confirme.

Con su regla en FRENA, vuelve lo de antes: el ingreso a fabricación pide su
código con OT y la avería, un equipo del padrón. Lo comprueban el check 586 y
`herramientas/banco/probar-vehiculo-y-averia-sin-esperar.mjs`.

## La factura antes de la OT

Desde la migración `20261229600000` (plan «áreas conectadas pero
independientes», entrega 6A; StudioGRCI, 2026-12-16, decisión 1). La
regla 2 de «Entre áreas» (`CODIGO_INTERNO_PARA_FACTURAR`) pasa a gobernar su
candado y queda en AVISA. El paso que falta es de `ordenes.crear`
(Administración).

| Qué | Quién | Cómo |
| --- | --- | --- |
| Registrar la factura de una cotización aprobada sin OT, en `/contabilidad/facturacion` | `contabilidad.facturar` (Contabilidad) | La de una unidad, la de una unidad sin OT de una cotización de varias o la de toda la cotización. Entra sin código interno, Tesorería la tiene por cobrar desde ya (con un aviso que dice que no tiene OT) y a Administración le queda el pendiente. Sin motivo escrito: lo dice junto al botón. La OT que se quedó sin código y la unidad que pasó a otro comprador siguen sin facturarse. |
| Cargar la OT de esa cotización, en `/cotizaciones/pdf` | `ordenes.crear` (Administración) | Como siempre. La factura toma el código de su unidad sola, una vez; el pendiente se cierra cuando todas sus unidades lo tienen y a Contabilidad le llega el aviso. La ventana de la OT avisa qué unidad libre ya tiene factura. |
| Cobrar la factura sin código, en `/tesoreria/por-cobrar` | quien ya cobra (Tesorería) | Igual que las demás; el aviso del cobro dice la cotización. El movimiento de caja de ese cobro se queda sin código interno aunque después la factura lo tome: la caja no se corrige (`fn_caja_registro_guardia`), y el código lo dice la factura. |
| Consultar la factura antes de su OT | quien ve las cotizaciones aprobadas (Gerencia) | La tarjeta dice «Facturada antes de su OT», sin botones. |

Una factura anulada cierra su pendiente y ya no toma código. Lo que dice una
factura no se corrige: el código se escribe solo, una vez, y solo desde la
carga de la OT.

Con la regla en FRENA, vuelve lo de antes: la factura pide la OT con su
código. Lo comprueban el check 587 y
`herramientas/banco/probar-factura-antes-de-la-ot.mjs`.

## El código interno con trabajo no se cambia

Desde la `20270103100000` nadie cambia ni quita el código interno de una unidad
si ese código ya lleva algo vigente (requerimientos, compras, servicios, horas,
etapas, planos, reportes, facturas, caja, un área marcada «No la lleva», el
diseño que le puso Trámites…), ni
Administración ni el administrador: todo eso lo guarda escrito y se quedaba en el
código de antes, con la unidad partida en dos. Va en un disparador de `unidades`, no en un permiso:

| Quién | Qué puede |
| --- | --- |
| Administración (`ordenes.editar`, «Editar OT»). El rol de jefe de taller también lo tiene, pero ya no admite cuentas | Dar el código a la unidad que no lo tiene y corregir el que nadie usó. El que ya lleva trabajo, el de la unidad con otra OT o con el costo cerrado lo leen con su motivo (`traba_del_cambio_de_codigo`) y no lo escriben. Si el código que dan ya tiene algo registrado y no es de ninguna unidad, lo confirman antes (`lo_que_ya_tiene_el_codigo_nuevo`). Las dos preguntas piden el mismo permiso que el cambio. |
| Diseño (`diseno.unidades`) y Ventas (`clientes.editar`), por la API | Lo mismo: su política deja escribir la unidad y el disparador rechaza el cambio del código. |
| Administrador, por la API | Lo mismo; tampoco borra la unidad si su código lleva trabajo: la desactiva. |

Lo anulado, lo quitado, lo rechazado y la salida que volvió entera no cuentan. Al
corregir un código (también si se quitó y se dio otro después), los avisos sin leer
de la OT pasan al nuevo y quien ya leyó el de antes recibe otro (Diseño, el taller
y quien lo haya recibido). La cuenta (`lo_que_lleva_el_codigo`) lee por encima del
RLS y no la llama nadie desde la API. Comprobado con el check `630` y con clic por
puesto en el banco (`probar-codigo-con-trabajo.mjs`).

Desde la `20270103110000`, cargar o mover la OT tampoco parte la unidad:

| Quién | Qué puede |
| --- | --- |
| Administración (`ordenes.crear`), en «Crear la OT» y «Subir el PDF de la OT» | Antes de cargarla, confirma con una casilla lo que la base le pregunta (`antes_de_dar_el_codigo`): la OT anulada tenía otro código, y con trabajo; el código ya tiene algo y no es de ninguna unidad; o es de otra unidad del mismo cliente, a la que se suma. No es un candado: solo quien carga la OT sabe si es el mismo vehículo. Escrito con otro separador (`/45` por `_45`) es el mismo código, y vale como ya está (`como_se_escribe_el_codigo`). Con la factura de antes de la OT, de esa unidad o de toda la cotización (`unidades_libres_con_factura_de_todas`), las dos pantallas lo avisan. |
| Administración (`ordenes.editar`), con «Poner cliente» | Como siempre. Si el cliente ya tenía una unidad con esa placa, la OT pasa a esa unidad con su código, y las otras OT del taller de ese vehículo van con ella; la pantalla dice qué pasó. No las junta, y dice qué hacer, si las dos unidades tienen trabajo en su código, si el costo de ese código está cerrado (lo reabre Gerencia) o si la del cliente cerró su costo en la OT. |
| Administración (`ordenes.editar`), en «Editar OT», con un código que ya tiene otra unidad | El rechazo dice de qué OT y de qué cliente es (`de_quien_es_el_codigo`). |

La pregunta pide el mismo permiso que la carga. A quien no carga ni edita OT,
`como_se_escribe_el_codigo` le devuelve lo que escribió y la de las facturas, nada:
no sirven para averiguar qué códigos hay. Comprobado con el check `631` y
con clic en el banco (`probar-cargar-la-ot-sin-partir-la-unidad.mjs`).

## La garantía sin esperar

Desde la migración `20261229700000` (plan «áreas conectadas pero
independientes», entrega 6B; StudioGRCI, 2026-12-16, decisiones 1 y 5). Las
reglas 4 (`UNIDAD_REGISTRADA_PARA_LA_GARANTIA`) y 5
(`GARANTIA_TERMINADA_PARA_ANOTAR_LA_CAUSA`) de «Entre áreas» pasan a gobernar
su candado y quedan en AVISA. El paso que falta de la 4 es de `diseno.unidades`
(Diseño); el de la 5, de `garantias.atender` (Administración).

| Qué | Quién | Cómo |
| --- | --- | --- |
| Registrar el reclamo con la unidad «por confirmar», en `/garantias` | `garantias.registrar` (Ventas) | Si la unidad no está en la lista, elige el cliente y la describe (3 a 200 letras). Entra con su número RG sin unidad; a Diseño le queda el pendiente. Sin motivo escrito: lo dice junto al botón. |
| Confirmar la unidad, en `/unidades` («Reclamos de garantía con la unidad por confirmar») | `diseno.unidades` (Diseño) | Elige cuál de las unidades activas del cliente es, una vez. El pendiente se cierra y a Administración (y a quien lo registró) le llega el aviso. Si la unidad no está registrada, Ventas la agrega en la ficha del cliente: Diseño no da de alta unidades. |
| Enlazar o abrir la OT de garantía | `garantias.atender` (Administración) | Solo con la unidad ya confirmada: la unidad provisional no va a costos (decisión 5). Mientras tanto puede cerrarlo como «No procede» o anularlo. |
| Anotar la causa antes de que la garantía esté terminada, en `/garantias/[id]` | `garantias.causa` (Calidad) | Con su OT enlazada y viva. La causa queda anotada, con quién y cuándo, y no se cambia; el reclamo sigue abierto («Causa anotada») y a Administración le queda el pendiente, que cuenta en su «Te toca» y en la lista: cuando el taller termine, da por terminada la garantía. Con la regla en «Se quita» no hay pendiente; la unidad por confirmar se le cuenta a Diseño en «Te toca» aparte. |
| Dar por terminada la garantía en su OT | `ordenes.editar` (Administración, Jefe de taller) | Como siempre. Si el reclamo ya tiene su causa, se cierra solo (también si la OT pasa a Terminada por su estado) y se cierra el pendiente. |
| Consultar | quien ve los reclamos (Gerencia) | La lista, la ficha y la bandeja de Unidades, sin botones. |

Con la causa ya anotada, el reclamo no se cierra como «No procede»: se le
enlaza otra OT de garantía. Anular el reclamo cierra sus dos pendientes.

Con las reglas en FRENA, vuelve lo de antes: la unidad se elige de la lista y
la causa espera a la garantía terminada. Lo comprueban el check 588 y
`herramientas/banco/probar-garantia-sin-esperar.mjs`.

## La orden de pago de tributos

Desde la migración `20261230601000` (StudioGRCI, 2026-12-22: «sobre las órdenes
que voy a generar para el pago de tributos, ¿cómo sería el proceso?»). En
`/tributos`, «Pago de tributos», con su número `OPT-0001-2027`. No pide
proveedor ni material, no suma IGV encima, no se marca «Recibida» y no sube el
costo de ninguna unidad.

| Qué | Quién | Cómo |
| --- | --- | --- |
| Emitir la orden: tributo, mes que se declara (o año, en la renta anual), monto, vencimiento y la declaración | `tributos.emitir` (Contabilidad) | `tributos_emitir`. La segunda del mismo tributo y mes (un saldo, los intereses, una rectificatoria) pide decir por qué en la nota. Lo que se declara es de un mes que ya empezó y vence después de que termina; una cuota (ITAN, fraccionamiento) u otro tributo puede ser hasta del mes siguiente. A Gerencia le llega el aviso, con la nota. |
| Emitirla ya compensada con retenciones, con el día, el número y el comprobante de la compensación | `tributos.emitir` (Contabilidad) | `tributos_emitir` con `p_compensada` (migración `20270116100000`; StudioGRCI, 2026-12-23: «Contabilidad la hace sola»). Nace cerrada (`COMPENSADA`): Gerencia no la aprueba, pero recibe el aviso; Tesorería no la paga y la caja no se mueve. No va con EsSalud ni ONP. El día no puede ser de después de hoy ni de antes de que termine el mes que se declara. Si la compensación no cubre todo, va por lo compensado y el resto en otra orden, con su nota. |
| Aprobarla o rechazarla con su motivo, en `/tributos` o desde «Por decidir» | `tributos.aprobar` (Gerencia) | `tributos_decidir`, una vez. Aprobada, avisa a Tesorería; rechazada, a Contabilidad. |
| Volver a emitir la rechazada | `tributos.emitir` (Contabilidad) | Otra orden con otro número, que dice a cuál reemplaza: la que se elige con «Volver a emitir» o, desde «Emitir orden de pago», con la marca «Esta reemplaza a la…». El sistema no lo adivina: sin la marca, la nueva sale aparte (los intereses, un saldo) con su nota, y la rechazada sigue esperando. La rechazada no se corrige. |
| Pagarla entera, con la cuenta de la caja, el número de operación y la constancia | `tesoreria.registrar_pagos` y `tesoreria.caja` (Tesorería) | `tributos_pagar`, solo la aprobada y por el monto aprobado. El egreso sale solo en la caja diaria (`PAGO_TRIBUTO`). |
| Anular un pago mal registrado, con su motivo | los mismos dos (Tesorería) | `tributos_anular_pago`: anula también su egreso y la orden vuelve a quedar por pagar. |
| Anular la orden que no tiene pago, con su motivo | `tributos.emitir` (Contabilidad) | `tributos_anular`. Queda con su número, quién y cuándo. La compensada también se anula, conserva su comprobante y a Gerencia le llega el aviso. |
| Ver todas las órdenes, sus declaraciones y sus constancias | quien emite, aprueba o paga (`tributos_ve`) y el administrador | El administrador ve, pero no emite, no aprueba ni paga: cada paso es de su área. |

La tarea `revisar_tributos` avisa a quien le toca el paso a los 5, 3 y 1 días de
vencer, el mismo día, y una vez al vencer. El código de pago de SUNAT (NPS) vence
el día en que se genera: lo saca Tesorería ese día y no se guarda en la orden.
Cada aviso lleva a `/tributos?orden=…`, que abre la pestaña en la que la orden
está hoy, no la de cuando salió el aviso.
El que se paga con la cuenta de detracciones sigue el camino de siempre: Gerencia
lo aprueba y Tesorería lo paga eligiendo esa cuenta de la caja.
Lo comprueban los checks 592 y 730, `herramientas/banco/probar-orden-de-tributos.mjs`
y `herramientas/banco/probar-tributo-compensado.mjs`.

## Los sueldos de la oficina, de RR. HH. a la caja

Desde la migración `20270124100000` (StudioGRCI, 2026-12-23: lo que sale solo de
la cuenta en Caja diaria «vale para los sueldos de oficina que registra Recursos
Humanos»). Cada puesto hace lo suyo, como con los recibos por honorarios del
personal.

| Qué | Quién | Cómo |
| --- | --- | --- |
| Registrar el sueldo de una persona de la oficina, con sus días y sus descuentos | `rrhh.personal` (Recursos Humanos) | `rrhh_registrar_pago_oficina`, como antes, en `/rrhh/pagos-oficina`. Entra al costeo, y si queda algo que depositar le llega el aviso a Tesorería. El que ya se depositó se registra diciéndolo («Ya se depositó») y no le llega; tampoco el de quien cobra con recibo por honorarios, que va solo al costeo porque Tesorería paga su recibo. Y un recibo no se carga sobre los días de un sueldo que ya se depositó o que deposita Tesorería. |
| Ver a quién se le paga: nombre, cargo, días y sueldo (`tesoreria_sueldos_de_la_oficina`) | `tesoreria.registrar_pagos` y el administrador | Sin los aportes ni la nota de Recursos Humanos. La cuenta de banco de la persona, solo Tesorería y solo mientras está por pagar. |
| Pagarlo: de qué cuenta salió, qué día, cuánto se depositó y la operación | `tesoreria.registrar_pagos` y `tesoreria.caja` (Tesorería) | `tesoreria_pagar_sueldo_oficina`, en `/tesoreria/sueldos-oficina`. Puede ser menos que el sueldo si se retuvo AFP, ONP o renta; nunca más. El egreso sale solo en la caja diaria (`PAGO_OFICINA`), sin el nombre de la persona, y a Recursos Humanos le llega el aviso. |
| Anular un pago mal registrado, con su motivo | `tesoreria.registrar_pagos` y, por su egreso, `tesoreria.caja` (Tesorería) | `tesoreria_anular_pago_sueldo_oficina`: anula también su egreso y el sueldo vuelve a quedar por pagar. El motivo lo leen Tesorería y Recursos Humanos: la caja, que la ve Gerencia, dice solo que se anuló. |
| Anular el sueldo | `rrhh.personal` (Recursos Humanos) | El que Tesorería ya pagó no se anula hasta que ella anule su pago. Del que esperaba, a Tesorería le llega que ya no se paga. |
| Ver cuánto se depositó a cada persona (`oficina_pagos_tesoreria`) | `rrhh.personal`, `tesoreria.registrar_pagos` y el administrador | Nadie más: Gerencia ve en la caja el egreso, sin el nombre ni enlace. La tabla no se copia a `audit_log`. |

Los sueldos registrados antes de la migración no le salen a Tesorería: ya se
habían depositado. Con el sueldo de un mes que ya pasó, el formulario no supone
nada: pide elegir si ya se depositó. Lo comprueban el check 645 y
`herramientas/banco/probar-sueldos-de-la-oficina.mjs`.

## Las reglas de la planilla diaria

Desde la migración `20270126100000` (StudioGRCI, 2026-12-23: «eso permite que
pueda modificarlo ella en configuraciones»). En `/rrhh/reglas-de-la-planilla`
van las tres que confirma el contador de la empresa: cuánto más se paga la hora
trabajada un domingo o feriado, el domingo de quien faltó algún día de esa
semana, y el mes de quien entra a mitad de mes.

| Qué | Quién | Cómo |
| --- | --- | --- |
| Guardarlas desde una fecha | `planilla_diaria.reglas` (Recursos Humanos) | `planilla_diaria_guardar_reglas`. No se corrigen ni se borran: se guardan otras, que mandan desde su fecha, y queda quién y cuándo. No rigen en días que una planilla vigente ya pagó: lo enviado a Tesorería no cambia. |
| Verlas, con sus cambios | quien arma, paga o consulta la planilla diaria (Recursos Humanos, Tesorería y Gerencia) y el administrador | Se entra también con el botón «Reglas de la planilla» de `/planilla-diaria`. El administrador las ve y no las cambia. |

El permiso va aparte de `planilla_diaria.preparar` para poder dárselo a otro
puesto sin que arme la planilla. Mientras nadie guarde ninguna, la planilla paga
como antes: sin recargo, el domingo entero y los días de calendario, y las dos
pantallas dicen que falta confirmarlo. Las reglas de tardanza y de horas extras
siguen en su pantalla. Lo comprueban el check 750 y
`herramientas/banco/probar-reglas-de-la-planilla.mjs`.

## El menú de cada puesto

Desde el 2026-10-14 cada puesto tiene su propio menú (`MENU_POR_PUESTO` en
`src/lib/navegacion.ts`): el dashboard arriba, después su trabajo en el orden en
que lo hace y al final lo que solo consulta. Las pestañas del teléfono son las
de la última columna, en ese orden, más «Más». Cada entrada aparece solo si el
permiso del puesto deja abrir esa pantalla. ADMIN y los puestos sin menú propio
ven el catálogo entero filtrado por permiso, con las áreas en el orden del
circuito (Principal, Ventas, Diseño e Ingeniería, Requerimientos, Almacén,
Logística, Supervisión, Contabilidad, Tesorería, Recursos Humanos, Administración del sistema)
y cada pantalla compartida una sola vez. Se armó entrando con cada cuenta de
producción.

Desde el 2026-10-15 el orden va por importancia: arriba lo que espera por el
puesto cada día (lo que, si no lo hace, traba a otra área), después lo que
lleva sin apuro y al final lo que consulta. Los puestos con muchas pantallas
las reparten en grupos con nombre; en la tabla, cada grupo va separado por
punto y coma con su nombre delante.

| Puesto | Su trabajo, en orden | Consultas | Teléfono |
| --- | --- | --- | --- |
| Requerimientos | Requerimientos, Insumos por autorizar (desde el 2026-12-03: da el visto a lo que se pasa del metrado), Vehículos (con la ficha de ingreso y salida y la revisión de Tesorería), Préstamos entre códigos (desde la `20261212150000`: registra o enlaza el RQ de reposición) | Stock en almacén (desde el 2026-10-20), Gasto por código interno | RQ, Autorizar, Stock, Vehículos |
| Almacén | Por atender: Atención de requerimiento, Materiales por código; Almacén: Kardex, Inventario por familia (desde el 2026-12-10: ajusta a mano y clasifica; desde el 2026-12-22 une los repetidos), Reposición de stock (desde el 2026-11-20), Préstamos entre códigos (desde la `20261212150000`: anula el que volvió entero), Stock en almacén (desde el 2026-10-20, el que comparte con Supervisión, Requerimientos y Administración), Equipos (desde el 2026-11-25, para anotar quién tiene cada uno), Observaciones de calidad (desde el 2026-11-26) (EPP, Consumibles, Accesorios y Materia prima salieron del menú el 2026-10-15: se abren desde el tablero de arriba del kardex) | — | Atención, Materiales, Kardex, Dashboard |
| Logística | Atención de requerimiento, Reposición de stock (desde el 2026-11-20), Gestión de compras, Órdenes de compra, Órdenes de servicio (sin «Compras agrupadas» desde el 2026-10-15: eran las compras por OT) | Adquisiciones, Proveedores, Valorización del almacén (Aprobación de compras se abre por su dirección; el visto de cada OC se ve en Órdenes de compra) | Atención, Gestión, OC, OS |
| Conductor de Logística | Recojos | — | Recojos, Dashboard |
| Gerencia | Códigos internos, segundo después del Dashboard, y Entre áreas (desde la `20261220100000`, después de Resultados: qué espera a cada área y hace cuánto, en consulta); Por aprobar: Por decidir (desde el 2026-11-26: lo que espera su decisión en cotizaciones, órdenes de trabajo (desde el 2026-12-23, las que cuenta su globo con `ordenes.aprobar`; la que abrió el taller no), compras y servicios, pagos detenidos por una OC sin aprobar, reportes diarios, trabajos sin orden y cierre de códigos, lo más antiguo primero y con sus días; desde la `20261230601000`, también las órdenes de pago de tributos, por su vencimiento, y en su grupo «Contabilidad», «Pago de tributos»; no se aprueba ahí, cada fila salta a su pantalla; cada grupo se lee solo con el permiso que lo resuelve), Cotización, Órdenes de trabajo (desde el 2026-11-26, para que su globo cuente las OT que esperan su aprobación), Aprobación de compras, Reporte diario (lo valida), Trabajos sin orden (desde el 2026-10-20); en «Almacén», Préstamos entre códigos (desde la `20261212150000`, en consulta y sin botones) | Desde el 2026-11-25, por área y en el orden del circuito, las demás pantallas que su permiso le deja leer (42, para 50 en todo su menú con Por decidir: 48 desde la `20261126310000` y Averías desde la `20261126100100`; más Inspecciones de calidad desde la `20261126700000`, y Garantías desde la `20261126991000`): Ventas (con Carrocerías y Garantías, sin registrar, enlazar ni anular), Diseño e Ingeniería (Seguimiento por código, Materiales, Informe semanal y Archivos DXF), Requerimientos (con Insumos por autorizar, que desde el 2026-12-03 va aquí porque el visto lo da Requerimientos, y Gasto por código interno), Almacén (con Materiales por código, Inventario por familia desde el 2026-12-10, sin ajustar ni clasificar, Equipos y Averías: las averías van con sus equipos desde el 2026-11-26, sin anular; en un grupo propio el menú no entraba en un monitor), Logística (con Gestión de compras), Administración (Subcontratos y, desde el 2026-11-26, Trámites: los consulta y aprueba su anulación, que le cuenta como pendiente), Contabilidad (con Adquisiciones, Facturación, Tipo de cambio, Gastos del mes y Gasto operativo) y Tesorería (con Cuentas por cobrar, Cuentas por pagar, Pagos de servicio, Recibos por honorarios y Caja diaria), sin registrar facturas, cobros, pagos ni movimientos; desde el 2026-12-02 «Finanzas» son esos dos grupos, a pedido de Gerencia (cada área con lo suyo; sus permisos no cambian; Gastos del mes y Gasto operativo van en Contabilidad aunque ese puesto no las abre, y Gerencia lo confirma); para que el menú siga entrando a 760 px con un grupo más, la cabecera plegada de cada grupo mide 24 px con ratón, no 28 (el dedo no cambia: 44) Recursos Humanos (con Tiempos de entrega y, desde el 2026-12-01, Informes del mes: el informe mensual que envía cada jefe de área, en lectura; desde la `20270126100000`, Reglas de la planilla, sin cambiarlas) y SSOMA y Calidad (Reportes de seguridad, desde el 2026-11-26, sin anular; Charlas e inducciones, desde la entrega 15.3, sin registrar ni anular; Inspecciones de seguridad, desde la entrega 15.4, sin registrar ni anular; e Inspecciones de calidad, desde el 2026-11-26, sin registrar ni anular: van en un mismo grupo porque un grupo más no entraba en un monitor; 55 en todo su menú, con Garantías; 56 con Inventario por familia). Los grupos de consulta salen plegados; «Por aprobar» no se pliega. Solo le cuentan pendientes y cifras, y van en «Tus módulos», lo que espera su visto y las cinco que ya tenía: Tiempos de entrega y las cuatro de Contabilidad y Tesorería (Adquisiciones y Gastos del mes; Cuentas por cobrar y Cuentas por pagar) | Códigos, Cotizar, Por decidir (en lugar de Aprobar desde el 2026-11-26, decisión de DKS), Reporte |
| Supervisor de área | Desde el 2026-10-20, en el orden que pidió DKS: Reporte diario (uno o varios códigos), Planos y etapas (lo que Diseño cargó para su área y las etapas que hace; de cada código, «Materiales y pedidos»), Subcontratos (los de su área, también Maestranza, sin montos ni recibos: inicio, fin y avance), RQ por unidad (desde el 2026-11-20: cada unidad de su área con «Nuevo RQ»), Requerimientos (lo que su área recoge de Almacén: cada RQ con su barra por insumo, para recoger y por llegar), Stock en almacén (lo que hay antes de pedirlo), Observaciones de calidad (desde el 2026-11-26: lo que Calidad le observó a su área, para marcarlo corregido), Gasto operativo (desde el 2026-11-27, después de Requerimientos: el de su área) | — | Reporte, Planos, Subcontratos, RQ (Stock, en «Más») |
| Supervisor General | Seguimiento por código, Informe semanal de Diseño; Clientes y Unidades (la cotización ya no); Requerimientos y Vehículos; Kardex (los cuatro almacenes, desde su tablero) y Valorización; Gastos del mes, cada bloque con el nombre de su área y en el orden del circuito | — | Seguimiento, RQ, Kardex, Dashboard |
| Administración | Códigos internos, segundo después del Dashboard (en lectura, desde el 2026-10-19); Administración: Cotización, Órdenes de trabajo, Garantías (desde el 2026-11-26), Trabajos sin orden (desde el 2026-10-20), Subcontratos, Gastos del mes, Gasto operativo (desde el 2026-11-27, de todas las áreas), Tipo de cambio; Requerimiento de Administración: Requerimientos, Atención de requerimiento, Órdenes de compra, Stock en almacén (desde el 2026-10-20; nace plegado desde el 2026-11-26, para que el menú entre a 760 px con los reclamos de garantía). Personal y Configuración salieron de su menú y de sus permisos el 2026-10-19: son del administrador del sistema | Órdenes de servicio (desde el 2026-12-11: la cuenta del proveedor y el control documental de cada OS), Evaluación de desempeño, Tardanzas, Observaciones, Vehículos, Clientes y, al final, Trámites (los consulta todos, desde el 2026-11-26) | Cotizar, Órdenes, Subcontratos, RQ |
| Tesorería | Adquisiciones, Caja diaria, Cuentas por cobrar, Cuentas por pagar, Pagos de servicio, Recibos por honorarios, Planilla diaria, Sueldos de la oficina (desde la `20270124100000`), Pago de tributos (desde la `20261230601000`). El tipo de cambio salió el 2026-10-20: lo registra Contabilidad | Cotización | Compras, Caja, Por cobrar, Por pagar |
| Contabilidad | Adquisiciones (la factura de compra y la guía de remisión), Facturación, Pago de tributos (desde la `20261230601000`), Documentación de unidades (desde el 2026-12-12: sube la factura de Metal Work), Órdenes de servicio (la detracción) | Kardex, Recibos por honorarios, Proveedores, Tipo de cambio (lo registra ella). Sin Cotización (la abre desde su factura en Facturación) ni Requerimientos desde el 2026-10-20 | Compras, Facturar, OS, Kardex |
| Diseño e Ingeniería | Por código interno: Planos, Gestión de materiales, Control de etapas, Archivos DXF; Diseño e Ingeniería: Órdenes de trabajo, Informe semanal, Evaluación de desempeño; Catálogos (plegado): Materiales (desde el 2026-11-26, para que el menú entre a 760 px), Carrocerías, Unidades; Observaciones de calidad (desde el 2026-11-26) al final de «Diseño e Ingeniería» | Requerimientos, Insumos por autorizar (del 2026-11-20 al 2026-12-03 era su trabajo y abría el menú; ahora solo lo consulta), Clientes | Planos, Materiales, Etapas, Órdenes |
| Colaborador de Diseño | Desde el 2026-12-07: Diseño e Ingeniería: Informe semanal de Diseño, Órdenes de trabajo, Requerimientos; Consultas: Materiales. Hasta entonces tenía además Observaciones de calidad, Gestión de materiales y Stock en almacén | — | Informe, Órdenes, RQ, Dashboard |
| Recursos Humanos | Reporte diario (lo valida), Horas extras, Planilla diaria, Subcontratos (mano de obra, desde la `20261201500000`); Control del personal (plegado desde el 2026-12-04): Personal, DNI de las cuentas, Asistencia, Tardanzas, Permisos, Observaciones; Planillas, costeo e informes (desde el 2026-12-04 un solo grupo plegado, que junta los de antes «Planillas y costeo», «Informes de las áreas» y «Entregas»): Planillas, Reglas de la planilla (desde la `20270126100000`), Costeo por código interno, Pagos de la oficina, Informes del mes, Funciones y objetivos, Tiempos de entrega; Compras de tu área: Mis órdenes de compra | — | Reporte, Planilla, Personal, Asistencia |
| Portería | Asistencia | — | Asistencia, Dashboard |
| Mantenimiento | Unidades de clientes (desde el 2026-11-26): OT de mantenimiento, Reporte diario, Requerimientos; Mantenimiento: Averías (desde el 2026-11-26), Equipos (desde el 2026-11-25), Gasto operativo (desde el 2026-11-27: el de su área) | — | OT, Reporte, Averías, Equipos (el Dashboard queda en «Más») |
| Agente de Ventas | Cotización, Clientes, Unidades, Carrocerías, Garantías (desde el 2026-11-26), Trámites (los de las unidades, en consulta, desde el 2026-11-26) | — | Cotizar, Clientes, Unidades, Dashboard |
| Gerencia Comercial (desde el 2026-11-25) | — | Ventas: Cotización (cada una lleva a su OT), Clientes, Unidades, Órdenes de trabajo, Garantías (los registra, desde el 2026-11-26), Trámites (los de las unidades, en consulta) | Cotizar, Clientes, Órdenes, Dashboard |
| Gerencia de Producción (desde el 2026-11-25) | Por validar: Reporte diario (da el visto de Gerencia); Avance: Seguimiento por código y Tiempos de entrega (de RR. HH., en consulta) | — | Reporte, Seguimiento, Entregas, Dashboard |
| Control de calidad (desde el 2026-11-26) | Inspecciones de calidad, Garantías (anota la causa) | Seguimiento por código, Órdenes de trabajo | Calidad, Garantías, Seguimiento, Dashboard (Garantías desde el 2026-11-26: anota la causa en el teléfono) |
| SSOMA | Reportes de seguridad (desde el 2026-11-25, con «Acciones correctivas» desde la entrega 15.2), Inspecciones de seguridad (entrega 15.4) y Charlas e inducciones (entrega 15.3); el EPP se suma con su entrega | — | Seguridad, Inspecciones, Charlas, Dashboard |
| Tramitador (desde el 2026-11-26) | Trámites; Documentación de unidades y Reporte PRODUCE (desde el 2026-12-12); Diseños por código (desde el 2026-12-23) | — | Trámites, Unidades, PRODUCE, Dashboard |

«Mi informe mensual» (desde la `20261201400000`) no es de un puesto: sale al
final, en «Reportar», a quien es responsable (`areas.jefe_id`) de un área activa
que presenta informe, sea cual sea su puesto, también si es el administrador, y
a nadie más. No hay permiso de la base detrás: lo pone la sesión
(`JEFE_DE_AREA`), y quién escribe el informe lo decide la base con
`es_responsable_del_area`.

Una pantalla nueva no aparece sola en estos menús: se suma al del puesto que la
usa. Si la ruta está mal escrita, TypeScript no compila.

Desde el 2026-11-25 todos los puestos llevan al final el grupo **Reportar**
(`RUTAS_PARA_TODOS`), con «Reportar incidente» para SSOMA, sin permiso. SSOMA
(en su grupo «SSOMA») y Gerencia (en «Consultas») ven la misma pantalla como
«Reportes de seguridad», una sola vez: el grupo «Reportar» no se les repite.
Desde el 2026-11-26 el mismo grupo lleva también «Reportar avería» (Plan 16.2),
sin permiso. Mantenimiento la tiene arriba como «Averías» y Gerencia en su grupo
de consulta «Mantenimiento»; a ellos tampoco se les repite abajo.

## El dashboard de cada puesto

Desde el 2026-10-15 la pantalla de inicio se llama **Dashboard** (antes
«Tablero») en el menú, en la pestaña del teléfono y en su título. Se lee de
arriba abajo:

1. **«Te toca»**: lo que espera por el puesto en cada pantalla de su trabajo, una
   fila por cuenta, en el orden del menú y con el enlace a donde se atiende
   (`pendientesGlobales`, en `src/lib/datos/pendientes-globales.ts`). Sin nada,
   dice «Nada te espera por ahora»; una cuenta que no se pudo leer sale como
   «No se pudo contar», nunca como cero. Portería y Mantenimiento no llevan
   cuentas y no tienen este bloque.
2. **Las cifras de su área** (`src/lib/datos/dashboard.ts`, `CIFRAS_POR_PUESTO`):
   cómo va su trabajo, cada cifra con el enlace a su pantalla, en filas llenas.
   Ninguna repite «Te toca»: el 2026-11-26 DKS quitó las que sumaban sus
   mismas cuentas («Por aprobar» de Gerencia, «Aprobadas sin código» de
   Administración, «Por facturar» de Contabilidad y «Planillas por pagar» de
   Tesorería).
3. Gerencia, además, los seis códigos internos con movimiento más reciente, con
   su avance y su costo. Diseño, su colaborador y Administración, que todavía
   llevan la OT, el bloque de órdenes de trabajo.
4. En el teléfono, sus módulos a un toque.

Entre el 2026-10-19 y el 2026-11-25 no hubo «Te toca»: DKS lo había quitado
para que el sistema no le dijera a nadie qué hacer. Volvió con la decisión 4 del
plan de orden y diseño, porque lo pendiente era una cifra más entre ocho o diez
y no llevaba a su lista. Dice qué espera y dónde, sin orden de prioridad. Lo
mismo sigue en los **globos del menú**: al lado del nombre en la barra lateral,
sobre la pestaña en el teléfono y, sumado, sobre «Más» cuando cuelga de un
módulo sin pestaña.

«Te toca», las cifras y los globos siguen la misma regla: salen **solo si la pantalla a la
que llevan es trabajo del puesto** (`rutasDeTrabajo`, en `src/lib/navegacion.ts`):
está en su menú, que ya se filtra por su permiso, y no en un grupo que solo
consulta, salvo lo que su puesto pone en `alInicio`. Por eso las áreas que
Gerencia consulta desde el 2026-11-25 no le traen pendientes ni cifras. Todo
se lee con la sesión de quien mira, así que el RLS y las funciones de la base
dejan fuera lo que no es suyo: el dashboard no abre nada que el puesto no vea
en su pantalla. Lo que se resolvía en la OT ya no se le cuenta a quien no tiene
la OT en su menú.

Lo que es de la persona y no de su puesto se cuenta a cualquiera, esté o no la
pantalla en su trabajo (`DE_CUALQUIER_PUESTO`): las acciones correctivas de
SSOMA a su cargo y, desde la `20261126950000`, las averías que reportó y
Mantenimiento cerró, que esperan que diga si quedaron bien (globo en «Averías»
o «Reportar avería», y una línea en «Te toca»). Desde la `20261126995000`
cuentan también las cerradas de quien ya no tiene cuenta, al responsable de su
área o a Mantenimiento (`averias_por_confirmar()`, que cuenta solo las cerradas
con la regla de la función que confirma).

Desde la `20261220100000` va por la misma puerta lo que el puesto debe entre
áreas: los documentos que siguieron sin esperar su paso
(`me_tocan` de `pendientes_entre_areas_de_mi_puesto()`). «Entre áreas» solo
está en el menú de Gerencia, así que a quién se le cuenta lo dice la base y no
el menú: sale como una línea al final de «Te toca», sin globo, y lleva a
`/entre-areas`. A Gerencia, que consulta y no tiene el permiso de esos pasos,
no le cuenta nada; al administrador tampoco: no es un puesto que deba pasos.
La misma consulta trae `hice_seguir`, lo que esa cuenta hizo seguir y otra
área todavía debe: va en otra línea, en tono neutro porque no le pide nada, y
lleva a `/entre-areas#hiciste-seguir`. A quien tiene `entre_areas.ver` no se
le pinta: lo ve en su tablero. Una línea de «Te toca» cuya pantalla no está en
el menú del puesto lleva el nombre y el ícono que esa pantalla tiene en el
catálogo (`moduloDelCatalogo`), y la tarjeta dice cuántas van «fuera de tu
menú».

| Puesto | Globos del menú | Cifras |
| --- | --- | --- |
| Requerimientos | Salidas de vehículo observadas por Tesorería; desde la `20261201100000`, pedidos de las áreas por validar; desde la `20261203400000`, lo que se pasa del metrado y espera su visto (en «Insumos por autorizar»); desde la `20261212150000`, los préstamos entre códigos que esperan su RQ de reposición (en «Préstamos entre códigos») | Requerimientos abiertos (y los pedidos por validar y los listos en almacén), Esperan compra, Vehículos en la planta, Salido del almacén por código |
| Almacén | Requerimientos por revisar, Requerimientos que esperan por él según su recorrido (por validar, dejar listos o marcar entregados; desde el 2026-11-26), Compras dejadas por validar, Salidas que esperan su formato firmado | Por llegar al almacén, Por reponer (la misma cifra de Reposición; al pie, lo que ya viene y lo que falta contar; desde el 2026-12-23), Materiales con saldo, Salidas este mes |
| Logística | Requerimientos que esperan por él según su recorrido (por comprar, programar o volver a traer; desde el 2026-11-26), Compras aprobadas por programar | OC en Gerencia, Con el conductor, Servicios en curso, Comprado este mes |
| Conductor | Compras por recoger o dejar | Por recoger, En camino, Dejadas este mes |
| Gerencia | Cotizaciones por revisar, Cotizaciones aprobadas sin código ni OT, Compras y servicios por aprobar (si la regla la hace aprobadora), Reportes diarios que esperan su visto, Órdenes de pago de tributos por aprobar y, en rojo, las que vencieron (desde la `20261230601000`) | Códigos con movimiento, Costo acumulado, Facturado y cobrado, Costo por completar; y los seis códigos más recientes |
| Tesorería | Facturas por cobrar, Facturas de compra vencidas y por pagar, OC con boleta por pagar, Boletas de una parte por pagar, OC con boleta pagadas de más o con factura en otra moneda, Servicios por pagar, Recibos por honorarios por pagar, Planillas diarias por pagar, Sueldos de la oficina por pagar (desde la `20270124100000`), Tributos por pagar y, en rojo, los que vencieron (desde la `20261230601000`), Salidas de vehículo por revisar | Por cobrar, Por pagar, Servicios por pagar, Honorarios por pagar |
| Contabilidad | Cotizaciones por facturar, Guías de remisión por cargar, Compras sin factura registrada, El cambio del dólar de hoy si falta (de lunes a viernes, sin los feriados) y los días pasados con documentos en dólares y sin su cambio (desde la `20270109100000`; decisión 21 del 2026-12-23: el recordatorio es solo de Contabilidad, aunque Administración también lo registra y ve esos días en su pantalla), Órdenes de tributos que Gerencia rechazó y faltan volver a emitir (desde la `20261230601000`) | Facturado este mes, Facturas de compra del mes, Guías cargadas este mes |
| Diseño | Códigos con un plano vencido (en rojo) y OT abiertas sin planos, los dos en «Planos» y con la misma cifra de su pastilla en la lista (desde el 2026-12-23; antes «sin planos» contaba los del flujo anterior de la OT y salía siempre); Informes por revisar y lo de la OT | Con etapas por terminar, Sin etapas, Planos sin recibir, Sin lista de materiales; y el bloque de la OT |
| Administración | Requerimientos de Administración que esperan por ella según su recorrido (desde el 2026-11-26) y lo de la OT | Requerimientos abiertos, Subcontratos vigentes, Gastos generales del mes, Clientes; y el bloque de la OT |
| Recursos Humanos | Reportes diarios que esperan su visto, Días con horas extras por decidir, Personas por enviar a la planilla diaria, Planilla del mes por cerrar | Personal activo, Marcaron ingreso hoy, Tardanzas del mes, Reportes diarios del mes |
| Portería | — | Marcaron ingreso hoy, Marcaron salida hoy, Tardanzas de hoy |
| Mantenimiento | Averías por atender (desde la `20261126950000`); desde la `20261126996000`, su reporte de hoy por subir solo el día en que tiene en la planta, sin pausa, el vehículo de una OT de mantenimiento abierta (no el domingo; lleva a su lista de OT), reportes observados por corregir y requerimientos de su área con algo para recoger | Averías por atender (reportadas o en atención desde la `20261126950000`, y cuántas detienen el trabajo, desde el 2026-11-26), Equipos parados, Con observación, Equipos en el padrón |
| Supervisor de área | Su reporte de hoy por subir (no el domingo), Reportes observados por corregir, Planos de su área por recibir, Requerimientos de su área listos para recoger | Reportes diarios del mes, Planos de su área (y etapas abiertas), Requerimientos de su área |
| Supervisor General | Códigos con etapas vencidas | Con etapas por terminar, Requerimientos abiertos, Vehículos en la planta, Por reponer |
| Agente de Ventas | Cotizaciones rechazadas por corregir | En revisión de Gerencia, Aprobadas este mes, Clientes |
| Gerencia Comercial | — | En revisión de Gerencia y Aprobadas este mes, de todo Ventas; Clientes |
| Gerencia de Producción | Reportes diarios que esperan el visto de Gerencia | Reportes diarios del mes (con cuántos esperan el visto de Gerencia, y lleva a «Falta Gerencia»), Con etapas por terminar |
| SSOMA | Reportes por clasificar, Reportes clasificados sin acción, Acciones vencidas de otros (lleva a «Acciones correctivas») | Por clasificar, Acciones vencidas, Reportados este mes (cuántos accidentes) |

ADMIN ve las cifras de Gerencia y todos los globos. Una cifra que no se pudo
leer sale con «—» y lo dice; nunca como si fuera cero.

## Visibilidad de documentos

- Los documentos de la OS (`documentos_orden_servicio`, migración
  `20261020210000`) los ven quienes la emiten, la pagan o la miran desde
  Adquisiciones: `compras.crear`, `tesoreria.pagar_servicios`,
  `tesoreria.ver_documentos`, `compras.detraccion` (Contabilidad) y
  `adquisiciones.ver`. Los pagos de la OC con boleta (`pagos_orden_compra`) y
  lo que el proveedor devolvió de ellos (`devoluciones_orden_compra`, con su
  constancia en `pagos-compras`), quien paga o consulta los pagos
  (`tesoreria.registrar_pagos`, `tesoreria.ver_documentos`), Logística
  (`compras.crear`) y Adquisiciones. Su copia en la auditoría (`audit_log`) pide
  esos mismos permisos, además de `auditoria.ver`.
- Los pagos de la boleta de una parte (`pagos_parte_con_boleta`, migración
  `20261022200000`) los ven los mismos: `tesoreria.registrar_pagos`,
  `tesoreria.ver_documentos`, `compras.crear` y `adquisiciones.ver`. La tabla
  no va a la auditoría genérica: cada pago queda con quién lo registró y quién
  lo anuló, y su egreso, en la caja. Desde la migración `20261022210000` el
  IGV que trae la boleta de una parte de una OC con factura suma al costo de
  sus códigos, entre los materiales (DKS, 22/10: «Sí, sumarlo»). Logística dice
  al anexarla si trae IGV: la nota de venta, el recibo o la boleta del Nuevo
  RUS no suman. Se reparte por el valor de cada código en la OC, porque la
  boleta no dice qué líneas trae. La línea la ve quien abre el costeo del
  código (`codigos_internos.ver`) y el gasto por código
  (`codigos_internos.gasto`); el total del código, también con `costos.ver`.
  No cuenta como salida del almacén.
- El PDF de cotización queda en `cotizaciones_pdf`; sus observaciones y
  versiones conservan su historial. Las liberaciones a Tesorería anteriores al
  2026-10-15 quedan como historial: desde la migración `20261015124000`
  Tesorería ve toda cotización aprobada sin que nadie se la libere.
- La cotización la ven Administración, Gerencia y Ventas, que la hace
  (`cotizaciones.ver_pdf_comercial`), y Contabilidad y Tesorería solo la
  aprobada (`cotizaciones.ver_aprobadas`, migración `20261015124000`), porque
  según ella Contabilidad factura y Tesorería cobra. Supervisión General y
  Diseño Líder ya no la ven (migración `20261015125000`, decisión de Gerencia
  del 2026-10-15), ni lo que delata su precio: el margen y el presupuesto de
  costo de cada OT. Diseño ve la OT, no la cotización.
- La factura de venta y sus cobros cuelgan del código interno de la unidad
  (`facturas_venta`, `cobros_factura_venta`); el código sale de la OT vigente
  que Administración cargó para esa cotización.
- La OT conserva `cotizacion_pdf_id` para trazar de qué cotización aprobada
  salió. El personal del taller no recibe ese documento ni su importe.
- Desde la migración `20261222100000` (plan de las OT en el sistema, entrega
  2; Administración, 14/12/2026) la cotización lleva su **forma de pago**
  (`cotizaciones_pdf.forma_pago`): Ventas la escribe al subirla y al
  corregirla, Gerencia la ve al aprobar, y cambiarla es una corrección (versión
  nueva que vuelve a Gerencia). La OT tiene la pestaña **«Cotización
  aprobada»** para todo el que ve la OT (`puede_ver_orden`): el número, la
  versión y la fecha de aprobación, la carrocería, la unidad, la entrega al
  cliente, la ficha técnica y los accesorios. Lo comercial —precio, IGV, forma
  de pago, el PDF y la OC del cliente— lo da `cotizacion_aprobada_de_la_ot`
  solo a quien pasa `ve_lo_comercial_de_la_ot()`: Gerencia, Gerencia
  Comercial, Administración, Contabilidad y Tesorería. La planta (Diseño,
  Supervisión, Calidad, el operario) y Ventas, dentro de la OT, reciben la
  misma fila con esos campos vacíos; la planta no lee la tabla de la
  cotización, y Ventas sí, en su pantalla de Cotización. Con
  una corrección por revisar o rechazada, la OT sigue en la versión aprobada y
  lo dice; la oficina lee el precio y la forma de pago de esa versión, que se
  archivan al corregir (`cotizaciones_pdf_versiones`, con el mismo permiso
  comercial), y lo de la corrección no sale hasta que Gerencia la apruebe. Comprobado
  con el check `573` y con clic por puesto en el banco
  (`probar-cotizacion-aprobada-en-la-ot.mjs`).
- Desde la migración `20261223100000` (StudioGRCI, 2026-12-17: «Sí, en su
  pantalla por código») quien trabaja por código y no abre la OT ve la misma
  cotización aprobada, sin nada comercial, donde ya trabaja:
  `cotizacion_aprobada_del_codigo(codigo)` da el número, la versión y la fecha
  de aprobación, la OT, la carrocería, la unidad, la entrega, la ficha y los
  accesorios de la OT vigente de esa unidad; no tiene columnas de precio, IGV,
  forma de pago, cliente, PDF ni OC, y no abre la OT ni la tabla de la
  cotización. La piden `codigos_internos.seguimiento` (Almacén, Supervisión
  general, Gerencia de Producción, Calidad y Gerencia, en la sección
  «Cotización aprobada» de `/seguimiento/codigo`), `codigos_internos.gasto`
  (Requerimientos, en la sección «Cotización aprobada» de
  `/requerimientos/gasto-por-codigo/detalle`),
  `codigos_internos.area` (la supervisión de cada área, que ya la ve en la OT) y
  `tramites.gestionar` solo para la unidad que tiene un trámite no anulado (el
  Tramitador, al pie del trámite). Ventas y el operario no la reciben. La OT o
  la cotización anuladas no salen. La misma migración arregla la pestaña de la
  OT: con una corrección por revisar o rechazada, la carrocería y las unidades
  son las de la versión aprobada, que desde ahí se archivan con ella
  (`cotizaciones_pdf_versiones.tipo_carroceria_id` y `cantidad_unidades`;
  archivada antes, la carrocería sale de la OT y las unidades quedan vacías). Comprobado con el check `574` y con clic por
  puesto en el banco (`probar-cotizacion-por-codigo.mjs`).
- **Solo vale el precio que Gerencia aprobó** (migración `20270102100000`).
  Mientras una corrección está por revisar, o si Gerencia la rechazó, el margen
  y el presupuesto de la OT y del código, el precio que congela el cierre del
  costeo y lo que lee Contabilidad en Facturación siguen con la última versión
  aprobada: su total, su moneda, su IGV, sus unidades y la fecha en que se
  aprobó. Lo de la corrección entra recién cuando Gerencia la aprueba, y la
  bandeja de Facturación la sigue marcando «en corrección», sin dejar facturar.
  Si el IGV de la versión aprobada quedó sin confirmar, el margen sale vacío
  hasta que Gerencia o Administración lo confirmen en el expediente: con una
  corrección abierta, su respuesta va a la versión aprobada, y la de quien
  registró la cotización, a su corrección (`confirmar_igv_cotizacion`; antes
  las dos caían en la corrección y la última pisaba a la otra). Lo resuelve
  `cotizacion_lo_aprobado`, que no se llama de afuera: la leen solo las
  funciones que ya exigen su permiso. Comprobado con el check `620`.
- La misma migración carga la merma y el presupuesto de cada OT al código con
  que se costea: los de una garantía o un mantenimiento van a «OT N», no a la
  unidad fabricada. También lo que Almacén saca para esa OT al elegir el
  vehículo, mientras no se anule; lo que sale con un RQ o con otro código va
  donde dice. El estado de
  cuenta de los contratistas nombra la OT de cada código. No cambia quién los
  fija ni quién los lee. Comprobado con los checks `621` y `559`.
- Y lo que vuelve al proveedor sin reposición deja de contar como comprado en
  el Costeo, en el gasto y en las compras del código: en la OC de dos códigos lo
  cargaba entero el que seguía en la línea. El IGV de la boleta de una parte,
  que no se recupera, y el descuento de una nota de crédito se reparten enteros
  entre lo que quedó de la OC (si volvió todo y ningún insumo sigue en ella,
  quedan sin código, como antes). Lo cuentan `compras_devueltas_sin_reponer` y
  `insumos_que_quedan_tras_devolver`, internas. Nadie gana ni pierde un permiso.
  Comprobado con el check `622`.
- `ordenes_trabajo` no guarda un monto de cotización. Lo que Tesorería cobra
  sale de la factura de venta (`facturas_venta`), no de la cotización.
- La cotización de venta no se arma ni se costea dentro de la aplicación. Se
  carga el documento existente como PDF; el flujo anterior de cotización,
  partidas y pagos se elimina.

## Verificación

La comprobación se ejecutó contra producción después de aplicar la migración,
con `set role authenticated` y perfiles reales:

- Ventas conservó `cotizaciones.crear` y lectura del expediente PDF.
- Jefatura de taller no obtuvo `cotizaciones.ver_pdf_comercial` ni filas de
  `cotizaciones_pdf`.
- La migración quitó las tablas, columnas, tipos y permisos beta; preservó
  `cotizaciones_pdf`, su vista, un registro PDF, y el vínculo PDF de la OT.
- La tabla del bucket `cotizaciones-pdf` sigue disponible; los demás recursos
  del circuito de prueba ya no existen.

Después de aplicar una migración, repetir pruebas con los roles que realizan la
acción. ADMIN no sustituye esa comprobación porque atraviesa RLS por una ruta
privilegiada.
