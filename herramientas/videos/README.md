# Videos de Metal Work

La plantilla fija de los videos que enseñan a usar el sistema. Todos salen con
los mismos colores, el mismo logo, los mismos rótulos, los mismos subtítulos y
la misma música: un video nuevo solo trae **su guion y sus capturas**.

Es un proyecto aparte de la aplicación, con sus propias dependencias
(`package.json` propio): nada de aquí entra al build de Next ni a Vercel.

## El formato

**Todos los videos se entregan en horizontal** (lo pidió DKS el 26/11/2026).
El vertical sigue en la plantilla, apagado: `hacer.mjs` no lo hace si no se le
pide por su nombre.

| | Horizontal | Vertical (no se entrega) |
| --- | --- | --- |
| Tamaño | 1920×1080, 30 fps | 1080×1920 (9:16), 30 fps |
| Duración | de 1 a 2 min | de 30 a 60 s |
| Pantalla | captura de monitor (1440) | captura de teléfono (390), letra grande y zoom más cerrado |

**Un video por tarea, no por puesto.** El título es la tarea («Cómo pedir un
RQ»). Si un cambio toca a varios puestos, un video por puesto y por tarea.

**Y uno por puesto, el recorrido, cuando se pide «todo lo del usuario».** DKS lo
pidió el 28/11/2026 («videos que expliquen todo lo que contiene el usuario, no
solo el proceso, igual que los manuales»). Un recorrido lleva `"clase":
"recorrido"` en su guion y sigue su manual: lo que tiene (Dashboard y menú),
cada pantalla o tarea (`"insignia": "Pantalla 2 de 6"` en el paso, en vez de
«Paso 2 de 9»), lo que no le toca, por qué importa y el cierre. Dura de 150 a
600 s, no de 1 a 2 min. `scripts/recorrer-pantallas.mjs` toma cada pantalla del
menú (el menú, su «Para qué sirve», su botón y su ventana) con los datos tapados,
y `cambiarA(cuenta)` de `captura.mjs` entra con la cuenta de otro puesto cuando
la tarea pasa por varios. En el Drive van partidos en partes de un minuto y
menos de 7 MB, el tope para subir por el conector. El 12/12/2026 se pusieron al
día los de Requerimientos, Almacén, Logística, Supervisión, Diseño y Colaborador
de Diseño (validar el RQ, Insumos por autorizar, préstamos, inventario por
familia, la OC por aprobar y el reporte del día siguiente).

Todo video tiene estas seis partes, en este orden. La plantilla las arma, y
`voz.py` y `revisar.py` no dejan pasar un guion al que le falte una, que las
traiga en otro orden, que cierre con otra cantidad de puntos o que use otra voz:

1. **Gancho** (primeros 5 s): qué gana quien lo ve.
2. **Portada** (2 s): logo, tarea y puesto.
3. **Antes y después**: cómo estaba y cómo se ve ahora.
4. **Paso a paso** en la pantalla real: zoom suave a lo que se toca, un
   recuadro rojo que lo resalta y un rótulo corto abajo.
5. **Por qué importa**: cómo ayuda al trabajo. El sistema guía, no ordena.
6. **Cierre**: resumen en 3 puntos y logo.

Español sencillo y frases cortas. La voz explica el porqué, no solo dónde tocar.
Subtítulos siempre visibles. Fundidos de 0,3 a 0,5 s, sin efectos.

## Con qué se hace

| Para | Herramienta |
| --- | --- |
| Las escenas | Remotion (React), con la plantilla de `src/plantilla/` |
| La voz | Microsoft Edge TTS, `es-PE-CamilaNeural`, velocidad normal o −5 % |
| Los tiempos de cada frase | Whisper (`faster-whisper`) |
| Las capturas | Playwright contra el **banco local**, con cuentas de prueba |
| La mezcla y el MP4 | ffmpeg: voz y música 25 dB por debajo, H.264 + AAC |
| La revisión de datos y subtítulos | Whisper y OCR (`tesseract`, idioma `spa`) |
| La revisión del sonido | ffmpeg (`ebur128`), DNSMOS de Microsoft (`speechmos`, licencia MIT) y un segundo Whisper |

```bash
cd herramientas/videos
npm install        # Remotion y playwright-core (usa el Chromium que ya tenga la máquina)
pip install edge-tts faster-whisper speechmos librosa pillow numpy
# y en la máquina: ffmpeg y tesseract-ocr con tesseract-ocr-spa
```

## Hacer un video

Hay cuatro hechos, que sirven de ejemplo:

| Video | Puesto | Muestra cómo |
| --- | --- | --- |
| `videos/como-subir-una-cotizacion-con-varias-unidades/` | Ventas | subir un documento inventado y declarar sus montos |
| `videos/como-cargar-la-ot-de-cada-unidad/` | Administración | otros puestos preparan el caso fuera de cámara; una ventana con error a propósito |
| `videos/como-registrar-la-factura-de-cada-unidad/` | Contabilidad | tapar un dato que la pantalla trae (el RUC del cliente de demostración) |
| `videos/como-pedir-un-rq/` | Supervisor de área | llenar un formulario y que otro puesto actúe fuera de cámara |

Las órdenes de abajo usan el primero; con los otros son iguales.

Algunos videos parten de lo que dejó otro, y entonces se capturan en orden sobre
un banco recién preparado. La cadena de la cotización va así: primero
`como-aprobar-o-rechazar-una-cotizacion` (sube 9001 y 9002, aprueba una y
rechaza la otra), después `como-subir-la-correccion-de-una-cotizacion` (corrige
la 9002) y al final `como-saber-donde-va-la-cotizacion-del-cliente` (le carga su
OT a la 9001 fuera de cámara). `como-completar-la-ot-sin-codigo-o-sin-fecha` usa
la OT 0005-2026 de la demostración tal como viene: va sobre un banco recién
preparado, porque al final de la captura esa OT ya tiene código.

La cadena de Diseño sale del código de la OT 0006-2026, que en la demostración
nace sin nada de Diseño: primero `como-subir-los-planos-y-los-dxf-de-un-codigo`
(plano 001 a Maestranza y dos DXF), después las etapas Habilitado y Ensamblaje
con fecha (las crea RR. HH.; su video sale con ese cambio), después
`como-armar-la-lista-de-materiales-y-fijar-la-merma` y al final
`como-recibir-el-plano-y-marcar-las-etapas-de-mi-area` (el supervisor de
Maestranza recibe el plano 001 y empieza Habilitado). `como-llenar-el-informe-semanal`
no depende de ninguno, pero va sobre un banco recién preparado: la semana de hoy
tiene que estar sin informe.

La cadena del código interno en el taller (entrega 3) usa el código
FUL_CM_N3_10_26/43 de la demostración, sobre un banco recién preparado y en este
orden: `como-enviar-el-reporte-diario` (el supervisor de Maestranza sube el
reporte de hoy), `como-dar-el-visto-de-gerencia-al-reporte-diario` y
`como-dar-el-visto-de-rrhh-al-reporte-diario` (cada uno da su visto; el segundo
tapa el costo del mes con `tapar`). `como-seguir-un-subcontrato-de-mi-area` y
`como-aprobar-un-trabajo-sin-orden` piden cada uno un banco recién preparado
(el primero se detiene si el supervisor ya reportó; el segundo hace fuera de
cámara el reporte del supervisor de flota). `como-seguir-el-avance-de-un-codigo`
solo mira: va en cualquier momento.

Desde el 2026-12-10, `como-enviar-el-reporte-diario` muestra también «Para el
siguiente día» y «Descargar PDF» (PR 346), y se detiene solo si el supervisor ya
subió el reporte de hoy: la demostración trae reportes de días anteriores.
`como-enviar-el-reporte-diario-de-acabados` (PR 351) arma fuera de cámara, con la
sesión del supervisor de Acabados, dos actividades en su cronograma del código
VPP_CM_N3_10_26/41 (Arenado de la carrocería y Pintado de acabado) y sube en
cámara el reporte sobre la primera. Se detiene si ese cronograma ya tiene
actividades; no choca con los de Maestranza.

La cadena de la salida de la unidad (entrega 4) usa la OT 0004-2026 y el vehículo
G9K284 (código PLA_CM_N3_10_26/44), sobre un banco recién preparado y en este
orden: `como-registrar-el-ingreso-de-un-vehiculo` (en cualquier momento: es el
código REP_CM_N3_10_26/42, aparte), después
`herramientas/videos/preparar/salida-de-la-unidad.sql` (solo para el banco local:
reabre la entrega de esa OT, que en producción no se deshace, para volver a
contar el camino de la salida desde la OT terminada), y luego
`como-liberar-una-ot-terminada` (Administración, porque Tesorería tiene el permiso
pero no la lista de órdenes en su menú), `como-revisar-la-salida-de-una-unidad` (pide
fuera de cámara la revisión como Requerimientos) y
`como-registrar-la-salida-de-un-vehiculo`. Las fotos son una ilustración dibujada
por `fotoDePrueba()` de `captura.mjs`, nunca una foto real. El aviso que sale al
responder o registrar dura menos de un cuadro y no se captura: se muestra su
resultado. `como-costear-las-horas-por-codigo-interno` y
`como-cerrar-el-costeo-de-un-codigo-interno` piden cada uno un banco recién
preparado (el primero carga horas que no se pueden repetir; el segundo cierra el
costeo de PLA_CM_N3_10_26/44); `como-ver-el-gasto-de-cada-codigo-interno` solo mira.

Los videos de los materiales con el camino del RQ (entrega 5) salen de la demostración
tal como viene, sin sembrar nada a mano (salvo el último), sobre un banco recién
preparado: desde el 2026-12-01 el pedido de un área nace «En Requerimientos» y Requerimientos
lo valida antes de que llegue a Almacén. `como-pedir-un-rq` (supervisor de Maestranza) deja un
pedido nuevo; `como-validar-el-rq-de-otra-area` ya no va aquí: desde el 2026-12-10 es parte de
la cadena del RQ de Diseño (abajo);
`como-registrar-un-rq` (Requerimientos registra, y por eso va directo a Almacén),
`como-pedir-el-rq-de-administracion` (no pasa por Requerimientos; el material nuevo lo da de
alta Almacén) y `como-avisar-que-lo-entregado-no-llego` (sobre el RQ-0004-2026 de la
demostración, entregado con 12 pernos) dejan cada uno su rastro: rehacer el banco antes de otra
corrida. `como-autorizar-los-insumos-de-un-rq` (Requerimientos desde el 2026-12-03, cuando el
visto pasó a ese puesto; antes era de Diseño) siembra fuera de cámara, con `sembrar.mjs` y la
sesión de cada puesto, el pedido de más electrodos que el metrado, su sustento y la validación
del pedido; la autorización la hace Requerimientos en cámara.

La cadena del RQ de Diseño (2026-12-10, después de los PR 355 a 357) va sobre un banco recién
preparado y en este orden: `como-pedir-material-para-una-ot` (el colaborador de Diseño pide 6
faros ámbar y 1 alarma de retroceso para la OT 0003-2026, solo insumos y cantidad), después
`como-validar-el-rq-de-otra-area` (Requerimientos completa el área, Maestranza, la
justificación, la fecha y la nota, y lo pasa a Almacén) y `como-atender-un-rq` (Almacén revisa
el stock y saca 4 faros con su foto; su `sembrar.mjs` pone fuera de cámara 4 faros y 3 alarmas
en el almacén, el pedido de guantes de Producción ya validado y la OC de los 2 faros que
faltan). Al final, `como-cargar-la-lista-de-materiales-de-un-codigo` (Diseño e Ingeniería, porque
desde el PR 355 el colaborador ya no tiene «Gestión de materiales»), que pide el código
FUL_CM_N3_10_26/43 «Sin lista»: va detrás de los otros tres para que la lista no cambie lo que se
pide fuera del metrado. Los insumos se eligieron sin medidas con barra («5/8"»), que la revisión
lee como montos y la captura taparía.

Los videos de las compras (entrega 6) también salen de la demostración tal como viene, sin
sembrar nada. Todos dejan rastro, así que cada uno pide un banco recién preparado, salvo donde
se dice: `como-hacer-la-oc-de-un-rq` (Logística) emite una OC nueva del RQ-0009-2026, que
queda esperando a Gerencia; `como-aprobar-una-compra` (Gerencia) aprueba la OC-5599-MW;
`como-programar-un-recojo` (Logística) le pone peso a la OC-5603-MW y la manda primera en la
lista; `como-hacer-la-ruta-de-recojos` (conductor) lleva la OC-5587-MW, que tiene que seguir
primera en la lista, hasta dejarla en almacén; `como-hacer-una-orden-de-servicio` (Logística)
emite una OS nueva; y `como-poner-precio-a-un-material-que-nunca-se-compro` (Logística) le fija
el precio al casco, y muestra el valor del almacén antes y después. Los tres últimos pueden ir
seguidos sobre el mismo banco, y también detrás del primero. El RUC de los proveedores, el
teléfono, el número de las guías de remisión y los importes que no son de la tarea salen
borrosos; en la ruta del conductor se tapa solo el número, envolviendo su texto antes de cada
captura.

Dos videos de compras y almacén se sumaron el 2026-12-10, después de los PR 358, 362 y 364, y
cada uno pide un banco recién preparado. `como-descargar-la-oc-por-aprobar` (Logística) baja el
PDF de la OC-5599-MW mientras espera a Gerencia, la aprueba fuera de cámara con la sesión de
Gerencia y la vuelve a bajar limpia; aprueba la misma OC que `como-aprobar-una-compra`, así que
no van seguidos. Chromium sin ventana no muestra un PDF: la hoja se pasa a imagen con
`pdftoppm` y se pone en un visor sencillo, y los recuadros salen de dónde está cada renglón en el
PDF (`pdftotext -bbox-layout`, los dos de poppler-utils). El RUC, la dirección, los teléfonos, los
correos, la cuenta y los importes del papel salen borrosos. `como-ajustar-el-inventario-por-familia`
(Almacén) le da fuera de cámara un ingreso a cuatro pinturas, cuenta en cámara (una menos y una
más), lo guarda como «Conteo», clasifica la BASE AL ACEITE en PINTURA y mira «Cambios». Se rehízo el
2026-12-23, cuando el inventario pasó a abrir con los que tienen foto (PR 412): Almacén les pone
antes, con su cuenta, una foto dibujada en el mismo `capturar.mjs`, y el proveedor real del catálogo
se cambia en el banco por el de la demostración.

Los videos de las facturas y los pagos (entrega 7) también salen de la demostración tal como
viene, y los seis pueden ir seguidos sobre un mismo banco recién preparado, porque cada uno toca
un documento distinto: `como-registrar-la-factura-y-la-guia-de-una-compra` (Contabilidad)
registra la factura que Logística anexó a la OC-5597-MW y le carga su guía;
`como-registrar-la-detraccion-de-una-os` (Contabilidad) le pone su tipo de servicio a la
OS-415-MW, que nació «no sujeta»; `como-cuadrar-la-caja-diaria` (Tesorería) cierra el día de la
caja chica; `como-registrar-un-cobro` cobra el saldo de la factura E001-9419;
`como-pagar-una-compra` paga la factura F001-11390; y `como-pagar-un-servicio` le paga al
proveedor de la OS-409-MW, que ya trae su detracción depositada. En ese orden la caja chica se
cierra antes de que los pagos muevan «BCP soles». Estas pantallas están llenas de importes, y un
renglón trae varios: en vez de tapar el renglón entero, `tapando()` de `captura.mjs` envuelve
solo el trozo de texto de cada importe que el video no declara (y de cada número de siete cifras
o más, guía y código interno), lo tapa para la captura y lo devuelve como estaba. En el banco el
lector de facturas no corre (la captura no sale del banco local), así que el formulario dice
«No se pudo leer la factura» y el video muestra el camino a mano.

Los videos de las personas y las planillas (entrega 8) salen de la demostración, y los siete
pueden ir seguidos sobre un mismo banco en este orden: `como-marcar-el-ingreso-y-la-salida`
(Portería), `como-pagar-la-planilla-diaria` y `como-pagar-un-recibo-por-honorarios` (Tesorería),
`como-registrar-el-tipo-de-cambio` (Contabilidad), y `como-armar-la-planilla-diaria`,
`como-registrar-un-permiso-y-revisar-las-tardanzas` y `como-registrar-a-una-persona-nueva`
(RR. HH.). El orden importa en dos sitios: la planilla se arma antes del permiso, porque el
permiso justificado de esa persona entra a la planilla y le cambia los importes que el video
declara; y la persona nueva va al final, para que no salga en las listas de los demás. La
planilla diaria necesita, fuera de cámara, los dos vistos de los reportes que la demostración
deja por validar (los da el propio `capturar.mjs` con la sesión de Gerencia de Producción y la
de RR. HH.), y el tipo de cambio necesita que hoy no lo tenga: la demostración lo carga, y el
`capturar.mjs` lo quita de la base del banco con `enLaBaseDelBanco()` antes de empezar. El DNI
y la cuenta de la persona nueva se escriben en su campo y salen borrosos.

Los videos de calidad, garantías y planta (entrega 9) salen de la demostración, y los siete
pueden ir seguidos sobre un mismo banco en este orden:
`como-marcar-corregida-una-observacion-de-calidad` (supervisor de Producción),
`como-atender-un-reclamo-y-abrir-su-ot` (Administración), `como-anotar-la-causa-de-un-reclamo`
(Calidad), `como-reportar-una-averia` y `como-reportar-un-incidente-de-seguridad` (los reporta
cualquier puesto; aquí, un supervisor), `como-registrar-una-charla-o-una-inspeccion-de-seguridad`
(SSOMA) y `como-cargar-una-ot-de-mantenimiento` (Mantenimiento). El orden solo importa en las
garantías: la causa se anota sobre la OT que abrió el video anterior. Dos de ellos necesitan
pasos de otros puestos, que el propio `capturar.mjs` da fuera de cámara con la sesión de cada uno
(`entrar()`): para la causa del reclamo, Gerencia aprueba la OT de garantía y Administración la da
por terminada (y la abre, si el video anterior no corrió); para la OT de mantenimiento, que la
demostración no trae, Administración la registra, Gerencia la aprueba y Requerimientos registra
el ingreso del vehículo. Todos ponen el reloj del banco a una hora de trabajo, para que un
reporte de avería no salga fechado de madrugada. El teléfono de contacto del reclamo sale borroso.

Los siete de la entrega 10 son los seis videos de puestos nuevos, que se hicieron fuera del
repositorio y aquí se rehacen con la plantilla, y el de «Por decidir». Salen de la demostración,
ninguno depende de otro y pueden ir seguidos sobre un mismo banco:
`como-registrar-una-inspeccion-de-calidad` (Calidad), `como-corregir-una-observacion-de-calidad`
(Diseño), `como-registrar-un-reclamo-de-garantia` (Ventas), `como-atender-una-averia`
(Mantenimiento), `como-clasificar-un-reporte-de-seguridad` (SSOMA), `como-registrar-un-tramite`
(el tramitador) y `como-decidir-lo-pendiente-en-por-decidir` (Gerencia). Dos dan fuera de cámara un
paso de otro puesto: para que Calidad tenga una corrección que levantar, el supervisor de
Producción marca corregida la observación de la demostración; y para que Diseño tenga una
observación, Calidad la registra en el código que todavía no tiene etapas. El de «Por decidir»
conviene grabarlo sobre un banco preparado con el reloj al mediodía (`reloj.mjs 13:00`): lo que la
demostración fecha «hoy» sale unas horas antes de la carga, y preparado de mañana «Decisiones
tomadas» lo muestra de madrugada. Salen borrosos los importes de «Por decidir», el contacto del
reclamo y el expediente de siete cifras del trámite de la demostración. También el ícono de
«Reporte diario» del menú en el de «Por decidir», que la revisión lee como «$3». Y en el de la
avería las dos tomas del reporte se hacen con el pliegue «Recorrido» abierto: con la página corta, la
revisión leía el número AV sin sus guiones, como dos números de cuatro cifras.

Los dieciséis de las correcciones de diciembre (lo que pidieron Logística, RR. HH. y Diseño
del 1 al 3 de diciembre de 2026, y además los cambios de esos días para Producción y Gerencia)
van en cuatro grupos. Cada grupo se captura
en su orden sobre un banco recién preparado; los grupos no dependen entre sí.

- **El material que no está en el catálogo (Logística y Almacén; piden el PR 328 unido):**
  `como-comprar-un-material-que-no-esta-en-el-catalogo` (Logística lo da de alta desde la misma
  orden; usa `barras` para que se vea la barra de la lista) y
  `como-revisar-un-material-nuevo-de-logistica` (Almacén confirma uno, corrige otro y une el
  tercero al del catálogo; Logística da de alta los tres fuera de cámara). El código provisional
  `PROV-…` sale borroso: sus cifras se leen como un DNI.
- **El subcontrato de mano de obra, de punta a punta:** `como-registrar-un-subcontrato-de-mano-de-obra`
  (RR. HH. da de alta al soldador y registra el SC-0007-2026),
  `como-reportar-el-avance-de-un-subcontrato-de-mano-de-obra` (el supervisor de Producción marca el
  inicio real y reporta 40 % en su reporte diario),
  `como-cargar-el-recibo-de-un-subcontrato-de-mano-de-obra` (RR. HH.),
  `como-pagar-el-recibo-de-un-subcontrato-de-mano-de-obra` (Tesorería) y
  `como-revisar-los-recibos-por-honorarios-de-mano-de-obra` (Contabilidad, que solo mira). El de
  Tesorería es el del soldador; `como-pagar-un-recibo-por-honorarios` sigue valiendo para los
  demás terceros, que sube Administración. Van en
  ese orden y cada uno se detiene si falta el paso anterior. El RUC, la cuenta y el pactado se
  escriben en su campo y salen borrosos; el recibo declara su bruto, su retención y su neto. El
  número del subcontrato en el título de su ficha va en letra de ancho fijo y la revisión lo lee
  como dos números de cuatro cifras: ahí se tapa, y se muestra en la lista.
- **Diseño:** `como-cargar-la-lista-de-materiales-de-un-codigo` (desde el 2026-12-10, Diseño e
  Ingeniería y en la cadena del RQ de Diseño, más arriba; antes era el colaborador, sobre
  FUL_CM_N3_10_26/43, que tiene que estar «Sin lista»; se tapa la medida «5/8"» de un perno, que
  se lee «S/8»), `como-poner-quien-evalua-en-la-evaluacion-de-desempeno` (deja una evaluación en
  borrador) y los cuatro de la ficha técnica: `como-adjuntar-la-ficha-tecnica-de-una-unidad`
  (Diseño, sobre VPP_CM_N3_10_26/41), `como-ver-la-ficha-tecnica-en-un-tramite` (el tramitador),
  `como-ver-la-ficha-tecnica-en-planos-y-etapas` (el supervisor de Acabados) y
  `como-ver-la-ficha-tecnica-en-el-seguimiento` (Gerencia de Producción). Los tres que solo miran
  adjuntan la ficha fuera de cámara si la unidad todavía no la tiene, con dos PDF inventados.
- **Producción y Gerencia:** `como-ver-cuanto-vale-tu-plano-al-reportar-el-avance` (sube un reporte
  del supervisor de Producción), `como-consultar-una-orden-de-trabajo-desde-supervision` (solo
  mira; se tapan las medidas de la unidad, que con sus dos decimales se leen como montos, y el
  chasis inventado) y `como-encontrar-contabilidad-y-tesoreria-en-el-menu-de-gerencia` (solo mira;
  se tapan todos los importes y espera a que la pantalla llegue entera antes de tapar, porque lo
  que llega después se pinta sin tapar).

Los tres de la OC directa de las áreas administrativas (lo pidió la reunión del 4 de diciembre
de 2026; migración `20261204420000`) son la misma tarea para tres puestos:
`como-hacer-la-oc-de-tu-area-en-rrhh`, `como-hacer-la-oc-de-tu-area-en-administracion` y
`como-hacer-la-oc-de-tu-area-en-contabilidad`. Cada área emite su OC desde «Mis órdenes de
compra», Gerencia la aprueba fuera de cámara, el área adjunta la boleta (un PDF inventado) y la
marca «Recibido». Salen de un banco recién preparado y pueden ir seguidos en cualquier orden,
porque cada área ve solo sus órdenes. Hasta que se pone el precio, los totales de la ventana dicen
«S/ 0.00» y se esconden. El gancho no empieza con «Compra lo…»: Whisper lo oye «Cómpralo» y la
revisión lo cuenta como dos palabras que faltan. Y el total se elige para que el OCR lo lea bien: «S/ 144.00» salió «144,00» y
«S/ 90.00» salió «0.00», y los dos se contaron como montos sin declarar; con «S/ 70.00» y
«S/ 50.00» pasó. Desde entonces `revisar.py` lee «70,00» (una coma con dos cifras detrás, que no
puede ser de miles) como 70.00: el OCR también confundía ahí el punto con una coma.

Los dos del estado de cuenta y el costeo de la mano de obra subcontratada (PR 370 y 372, del
10 y 11 de diciembre de 2026) van seguidos sobre un banco recién preparado:
`como-descargar-el-estado-de-cuenta-de-contratistas` (RR. HH.) siembra fuera de cámara, cada paso
con la sesión de su puesto, al soldador JUAN QUISPE PRUEBA con S/ 3,000 pactados en
FUL_CM_N3_10_26/43, sus reportes de 30 % y 60 % y un recibo de S/ 900 que Tesorería paga en la
semana del corte, y se detiene si el soldador ya está; después
`como-ver-la-mano-de-obra-subcontratada-en-el-costeo` (Gerencia, que solo mira) usa ese mismo
subcontrato y se detiene si no está. El Excel se baja de verdad con el botón; Chromium sin
ventana no lo muestra, así que LibreOffice lo pasa a PDF (calculando sus fórmulas) y va en un
visor sencillo, con los recuadros sacados de dónde está cada palabra en el PDF. La hoja es muy
ancha: entera, la letra no se lee, así que el video la muestra entera una vez y después acercada,
como Excel con zoom, corrida de costado. Y cada vista deja a la vista solo los importes de lo que
explica: con todos, la cámara a medio acercarse cortaba una cifra en el borde o juntaba dos
(«900.00 S/» salía «900.007»), y la revisión las contaba como montos sin declarar, aunque todos
los de la hoja lo estuvieran.

Cuatro cosas que la revisión enseñó aquí y valen para los que vengan. Mejor que «¿Por qué
importa? Porque…», «Esto importa porque…»: Whisper a veces oye lo primero como «Porque importa» y
la revisión cuenta dos palabras seguidas que faltan (aquí falló una vez; los de Logística y
Almacén lo dicen y pasaron). Lo mismo con una sigla pegada a una «y» («su RUC y su nombre»). Y dentro de un paso, el recuadro no se mueve de un resalte a
otro si entre los dos hay un monto: a medio camino lo corta y se lee otro monto; los dos resaltes
van juntos en una sola toma. Y el nombre de un campo hecho de dos palabras cortas («Va en») se oye
como una sola («Bain»): se señala con el recuadro y la voz no lo nombra.

### Los de las observaciones de Administración (entregas 1 a 9)

Las nueve entregas de las observaciones de Administración (PR 371 a 385, diciembre de 2026) tienen
26 videos, uno por tarea y por puesto. Los que crean algo salen de un banco recién preparado y se
detienen si lo que siembran ya está; los que solo miran y bajan un reporte van en cualquier momento.
Lo que no es del puesto que sale en cámara se hace fuera de cámara, con la sesión del puesto que lo
hace (`entrar('gerencia', formato)`) o, si no tiene pantalla en el camino, con la función de la base
y la sesión de ese puesto (`set local role authenticated`), nunca como ADMIN.

| Entrega | Videos (puesto) |
| --- | --- |
| 1 | `como-archivar-una-cotizacion-que-no-se-vendio` (Ventas), `como-seguir-la-produccion-y-el-cobro-de-las-cotizaciones` (Administración) |
| 2 | `como-cargar-la-ot-con-el-codigo-interno-sugerido`, `como-subir-la-oc-del-cliente-y-descargar-la-ot`, `como-sacar-el-reporte-de-ot-por-periodo` (Administración) |
| 3 | `como-buscar-una-oc-y-sacar-su-reporte`, `como-dar-de-alta-un-insumo-de-oficina`, `como-sumar-un-proveedor-a-administracion` (Administración) |
| 4 | `como-registrar-un-gasto-del-mes` (Tesorería), `como-llevar-el-control-documental-de-una-os` (Logística) |
| 5 | `como-registrar-un-vehiculo-con-su-soat`, `como-registrar-la-venta-de-un-activo` (Administración), `como-pagar-el-soat-o-el-seguro-de-un-vehiculo` (Tesorería) |
| 6 | `como-cargar-el-recibo-por-honorarios-del-personal` y `como-buscar-un-contratista-y-ver-su-ficha` (RR. HH.), `como-aprobar-un-recibo-por-honorarios-del-personal` y `como-aprobar-el-costo-de-un-subcontrato` (Gerencia), `como-pagar-el-recibo-por-honorarios-del-personal` (Tesorería) |
| 7 | `como-evaluar-a-una-persona-de-tu-area` (supervisor de área), `como-recibir-la-evaluacion-y-bajar-el-perfil-del-trabajador` (RR. HH.), `como-ver-los-indicadores-del-personal` (Administración) |
| 8 | `como-buscar-un-vehiculo-y-sacar-su-reporte` (Administración), `como-ver-el-historico-y-la-clasificacion-de-un-cliente` (Ventas) |
| 9 | `como-llenar-la-hoja-de-documentacion-de-una-unidad` y `como-sacar-el-reporte-produce` (Tramitador), `como-subir-la-factura-de-metal-work-de-una-unidad` (Contabilidad) |
| Contabilidad carga el RxH que falta (PR 402) | `como-cargar-el-recibo-por-honorarios-que-falta` (Contabilidad): el del personal desde «Recibos del personal» y el del contratista desde su subcontrato. Con solo cuatro montos inventados, el contratista cobra lo mismo que la persona |
| Préstamo entre códigos (PR 379) | `como-prestar-material-de-otro-codigo` (Almacén), `como-registrar-el-rq-de-reposicion-de-un-prestamo` (Requerimientos); comparten `scripts/prestamo-de-prueba.mjs` |

Comparten piezas en `scripts/`:

- `visor-pdf.mjs`: el PDF que baja el sistema, puesto en un visor (Chromium sin ventana no
  muestra un PDF). La hoja se pasa a imagen con `pdftoppm` y los recuadros salen de dónde está
  cada renglón (`pdftotext -bbox-layout`). Lo que no es de la tarea sale tapado con una barra
  opaca, no con un desenfoque que se pueda leer: seis cifras seguidas o más, un correo, un importe
  que no esté en `dejar`, los renglones de dirección y teléfono. `reportePorPeriodo(pagina)`
  maneja el pliegue «Reporte en Excel o PDF» que comparten las listas. Si el nombre del archivo
  lleva un RUC, el video lo pasa con puntos.
- `activos-de-prueba.mjs` (vehículos con su SOAT), `honorarios-de-prueba.mjs` (contratistas,
  subcontratos y recibos por honorarios, con un RUC de prueba que no existe),
  `evaluaciones-de-prueba.mjs` (la evaluación del supervisor de Maestranza) y
  `documentacion-de-prueba.mjs` (la hoja de una unidad, con un VIN de prueba).

Lo que enseñaron:

- `tapando` envuelve en `span[data-tapar]` lo que calza, pero solo se desenfoca si el `abrir` del
  video tapa `[data-tapar]`. El valor de un campo no es texto de la página: si muestra un RUC, el
  campo va en `tapar` por su selector.
- Las medidas de una unidad salen con dos decimales («9.20 m») y la revisión las lee como montos:
  van declaradas en `montosInventados` (el número solo pasa por su valor) y en `dejar`, y son
  tres, dentro del máximo de cuatro.
- Una foto de persona es siempre una silueta dibujada en el propio `capturar.mjs`, nunca una cara.
- Whisper oyó «Usa» como «Yo hace» al empezar, y «desde y hasta qué día» como «desde ella hasta
  qué días»: el gancho no empieza con un verbo corto y las frases evitan una «y» entre palabras
  cortas.
- En la tabla de proveedores la fila entera no cabe a 1440 y el botón del final queda cortado: se
  busca al proveedor antes, para que quede una sola fila.

### Los de Contabilidad del 18 de diciembre de 2026

Contabilidad pidió el procedimiento del registro de compras y de los recibos por honorarios. Son
dos, con la cuenta de Contabilidad, y ninguno depende de otro:
`como-registrar-la-factura-y-la-guia-de-una-compra` (se rehízo: la serie de la OC pasó a la
OC-7015-MW en el PR 397, y la OC de la demostración con la factura F002-4602 de Logística es ahora
la OC-7030-MW; deja rastro, así que va sobre un banco recién preparado) y
`como-revisar-los-recibos-por-honorarios-y-su-retencion` (solo mira, en cualquier momento: el
E001-31 por pagar sin retención y el E001-27 pagado, con su bruto, su retención del 8 % y su neto).
Contabilidad no carga recibos por honorarios: los suben Administración y RR. HH., los paga
Tesorería y ella los consulta para la retención. Dos cosas que enseñaron: Whisper oye «ocho por
ciento» como «8 %» y la revisión lo cuenta como dos palabras que faltan; y un recuadro solo sobre
el enlace del subcontrato pisa el número del recibo de arriba, que el OCR lee como el importe
«001.27»: se resalta el recibo entero.

### Los de las áreas conectadas (entrega 8A)

El plan «áreas conectadas pero independientes» (16/12/2026) cambió lo que hacen varios puestos en
sus entregas 1, 2, 3 y 7. Uno por tarea y por puesto, en este orden y sobre el banco que se indica:

| Entrega | Video (puesto) | Banco |
| --- | --- | --- |
| 1 | `como-ver-lo-que-espera-entre-areas` (Gerencia) | cualquiera: solo mira |
| 2 | `como-registrar-el-acta-de-conformidad` (Administración) | recién preparado y `preparar/salida-de-la-unidad.sql` encima; deja el acta |
| 3 | `como-recibir-una-compra-sin-la-entrega-de-logistica` (Almacén) | recién preparado; deja la OC recibida |
| 3 | `como-revisar-una-compra-que-almacen-recibio-sin-tu-entrega` (Logística) | el mismo, detrás del de Almacén; cierra el pendiente |
| 3 | `como-aprobar-una-os-sin-la-cuenta-del-proveedor` (Gerencia) | recién preparado; deja la OS aprobada y su proveedor sin cuentas activas |
| 3 | `como-registrar-la-cuenta-de-un-proveedor-aprobado-sin-ella` (Logística) | recién preparado, o detrás del de Gerencia; si la OS sigue por aprobar, la aprueba Gerencia fuera de cámara; deja la cuenta registrada |
| 7 | `como-cambiar-el-modo-de-una-regla-entre-areas` (Administrador del sistema) | preparado con `BANCO_CORREO=admin.local@metalwork.test`; deja la regla como estaba |
| 7 | `como-consultar-las-reglas-entre-areas` (Gerencia) | cualquiera con las reglas como las aprobó el plan; mejor detrás del anterior, que deja historial |

- Los dos de la regla 18 buscan la OC en el banco (la primera que ofrece «Recibir» sin la entrega, y
  la del pendiente que quedó abierto), o toman la de `OC=`: el número no va escrito, porque la serie
  de la demostración es la de producción.
- La cuenta bancaria del proveedor es inventada y va borrosa: lo escrito en un campo no es texto de la
  página y `tapando` no lo ve, así que la captura emborrona aparte los campos con números, el
  teléfono y el correo.
- Se tapan los importes, los RUC de demostración y lo que dice una regla con un monto («desde S/
  0.00», la regla 22): no son de la tarea. El proveedor de la OS pierde su cuenta fuera de cámara,
  en la base del banco.
- El administrador sale como «Administrador del sistema»: fuera de cámara se le cambian el nombre
  **y el cargo**, porque el menú muestra el cargo y no el rol (con solo el nombre decía «Gerencia /
  Administrador»).
- Whisper escribe «cien por ciento» como «100%» y la revisión lo cuenta como palabras que faltan:
  el acta dice «cuando el taller completó el avance».
- **Quedan viejos dos videos de antes**, porque la pantalla de `main` todavía dice lo de antes:
  `como-llevar-el-control-documental-de-una-os` (Logística: «Sin cuenta, Gerencia no aprueba»; la
  OS de `compras/servicios` dice lo mismo) y `como-cerrar-el-costeo-de-un-codigo-interno` (Gerencia:
  «si el taller ya registró el acta»; el detalle del código dice «El taller todavía no registró la
  entrega»). Se rehacen cuando se corrijan esos dos textos de la aplicación.

### Los de las áreas conectadas (entrega 8B, materiales)

La entrega 4 del mismo plan cambió lo que hacen Almacén, Logística y Gerencia con un pedido que se
queda esperando (reglas 15 y 17). Uno por tarea y por puesto; en un banco recién preparado van en
este orden, porque «Entre áreas» muestra solo los cinco más viejos de cada área:

| Entrega | Video (puesto) | Banco |
| --- | --- | --- |
| 4 | `como-aprobar-una-oc-sin-revision-de-stock` (Gerencia) | recién preparado; deja una OC aprobada y otra, revisada tarde, por aprobar |
| 4 | `como-comprar-un-rq-que-almacen-no-reviso` (Logística) | detrás del anterior; deja la OC emitida sin revisión de stock |
| 4 | `como-revisar-un-pedido-que-requerimientos-no-valido` (Almacén) | detrás del anterior; deja el RQ revisado sin validar |

- Lo que cambió para el otro lado de cada regla no es una tarea nueva y va en su manual, no en
  un video: Requerimientos valida como siempre el RQ que sale «Sin validar» (regla 15) y Almacén
  revisa como siempre el stock de un RQ que ya se compró (regla 17); la unidad por confirmar
  (regla 20) la cierra Almacén al recibir, con el paso de recibir de siempre.
- Cada uno pide sus RQ fuera de cámara con la sesión del puesto que los pide (el supervisor de
  Producción), por la política de su rol, y lleva su fecha diez días atrás solo en el banco
  (`session_replication_role = replica`) para que el plazo de la regla ya haya pasado.
- La búsqueda `?q=` de Atención no filtra la lista: la captura sube hasta la fila del RQ.
- El precio que se escribe en la OC va borroso aparte (lo escrito en un campo no lo ve `tapando`),
  y se tapan los importes de la lista.

### Los de las áreas conectadas (entrega 8B, personal, etapas, vehículos y equipos)

La entrega 5 del mismo plan dejó registrar sin esperar la ficha de RR. HH., su etapa, la OT del
vehículo o el equipo del padrón (reglas 30, 11, 9, 10, 14 y 35): uno registra «por confirmar» y el
área dueña lo confirma después. Un video por tarea y por puesto; en un banco recién preparado van
de dos en dos, porque el segundo de cada par confirma lo que dejó el primero:

| Entrega | Video (puesto) | Banco |
| --- | --- | --- |
| 5A | `como-marcar-a-alguien-que-no-esta-en-personal` (Portería) | recién preparado, con el reloj del banco: marca a las 07:56 a una persona sin ficha |
| 5A | `como-poner-en-el-reporte-a-alguien-que-no-esta-en-la-lista` (Supervisor de área) | detrás del anterior (si no está la marca, Portería la hace fuera de cámara); escribe a otra persona sin ficha |
| 5A | `como-confirmar-al-personal-por-confirmar` (Recursos Humanos) | detrás de los dos; fuera de cámara hace la ficha de quien se confirma y marca a un visitante que se descarta |
| 5B | `como-armar-la-etapa-de-tu-area-sin-esperar-a-rrhh` (Supervisor de área) | recién preparado; fuera de cámara le quita a Maestranza su etapa de un código de demostración |
| 5B | `como-confirmar-la-etapa-que-armo-un-area` (Recursos Humanos) | detrás del anterior; decide «No ampliar» con su motivo y confirma |
| 5C | `como-registrar-un-vehiculo-que-todavia-no-tiene-ot` (Requerimientos) | recién preparado; la placa `BNC-101` no tiene que estar en planta |
| 5C | `como-enlazar-un-vehiculo-con-su-ot` (Administración) | detrás del anterior; el código sale de `vehiculos_codigos_para_enlazar()` |
| 5C | `como-reportar-una-averia-de-un-equipo-que-no-esta-en-la-lista` (cualquier puesto, con la cuenta del supervisor de Maestranza) | con el reloj del banco: reporta a las 10:40 |
| 5C | `como-confirmar-el-equipo-de-una-averia` (Mantenimiento) | detrás del anterior; confirma el equipo del padrón |

- Las personas, la placa y el equipo son de prueba y llevan «Prueba» en el apellido o en el nombre.
  El DNI de la ficha que se hace fuera de cámara es inventado y no sale en el video.
- Los dos de vehículos tapan el RUC con `tapando({ patron: '\b\d{7,}\b' })` y el chasis con
  `tapar`: el código interno que se enlaza es de la tarea y se lee. `tapar` lleva siempre
  `[data-tapar]`, o el borroso de `tapando` no se ve.
- El de la etapa del supervisor quita fuera de cámara la etapa de Maestranza de un código de la
  demostración con `session_replication_role = replica`, solo en el banco: sin auditoría y firmada
  como quien la creó. Captura desde el filtro «Terminados» de Planos y etapas, porque con los planos
  ya recibidos la tarjeta de ese código no sale en la vista de siempre. Lleva las dos caras de lo
  mismo (la etapa por confirmar y la actividad fuera de su plazo, reglas 9 y 10): las dos pasan
  en la misma tarjeta y RR. HH. las decide juntas.
- La ficha que RR. HH. confirma se hace fuera de cámara con su sesión y las funciones de
  «Registrar persona», con un DNI inventado de la serie 999999xx de la demostración.
- Para repetir los de vehículos sin rehacer el banco, se anula antes el ingreso de `BNC-101` con
  `anular_registro_vehiculo` y la cuenta de Requerimientos: un registro no se borra.

### Los de las áreas conectadas (entrega 8C, factura, garantías y costeo)

La entrega 6 del mismo plan dejó facturar antes de la OT (regla 2), registrar el reclamo de una
unidad que no está en la lista (regla 4), anotar la causa de la garantía con el taller trabajando
(regla 5) y ver en «Entre áreas» lo que falta para cerrar un costeo (regla 38). Un video por tarea y
por puesto, en este orden sobre un banco recién preparado:

| Entrega | Video (puesto) | Banco |
| --- | --- | --- |
| 6A | `como-facturar-una-cotizacion-que-todavia-no-tiene-ot` (Contabilidad) | recién preparado; fuera de cámara Ventas sube la cotización inventada `9061-2026` y Gerencia la aprueba. Se detiene si `9061` ya existe |
| 6A | `como-cargar-la-ot-de-una-cotizacion-ya-facturada` (Administración) | detrás del anterior; carga la OT `9161-2026` y la factura toma el código |
| 6B | `como-registrar-un-reclamo-de-una-unidad-que-no-esta-en-la-lista` (Ventas) | recién preparado, con el reloj del banco: registra a las 10:20 una plataforma «sin placa a la vista» |
| 6B | `como-confirmar-la-unidad-de-un-reclamo-de-garantia` (Diseño e Ingeniería) | detrás del anterior; confirma la unidad del cliente |
| 6B | `como-anotar-la-causa-de-una-garantia-sin-esperar-al-taller` (Control de calidad) | detrás del anterior; fuera de cámara Administración abre la OT de garantía `9361-2026` en papel y Gerencia la aprueba |
| 6C | `como-ver-lo-que-falta-para-cerrar-un-costeo` (Gerencia) | cualquiera recién preparado; deja una salida sin precio de un disco de corte en la unidad entregada y la valoriza con la sesión de Logística, y en el `finally` la quita |

- Las otras caras van en los manuales, no en video: Tesorería cobra la factura sin OT como
  cualquier otra; Administración abre la OT de garantía cuando Diseño confirma, y el reclamo con
  la causa ya anotada se cierra al terminar la garantía; Gerencia solo consulta. Gerencia Comercial
  registra el reclamo en la misma ventana que Ventas, así que le sirve el video de Ventas: su manual
  lo nombra.
- El monto de la cotización es inventado (S/ 52,864.00 con IGV) y se declara en
  `montosInventados`: sin dos cifras iguales seguidas en la parte entera, porque con S/ 56,640.00
  el OCR de la revisión leía «5640.00» y lo tomaba por un monto real. Los demás montos de la demostración salen
  borrosos con `tapando`; donde el código interno es de la tarea, con `patron: IMPORTES`, para que
  se lea.
- Las horas («10:20 a. m.») se tapan junto con los montos: el OCR las lee como importes.
- En Unidades, la lista de la demostración va con el chasis (`/^[A-Z0-9]{10,20}$/`: hay uno de 18
  caracteres), el vehículo con su año y la capacidad borrosos con `tapar`: el OCR lee «AXOR 3344
  2019» como un DNI y «40.0 t» como un monto. La bandeja de reclamos de arriba se lee entera.
- Administración y Diseño no tienen «Entre áreas» en el menú: llegan desde «Te toca» del Dashboard.
- La salida del costeo se mete con `session_replication_role = replica` y el script se detiene si
  la base no es `mw_demo`. Lleva un material sin compra con precio ni valorización: si tuviera
  precio, no faltaría nada. El `finally` quita la salida y la valorización, pero el alta de la
  valorización queda en `audit_log` del banco, como cualquier prueba; se va al preparar el banco.

### Los de la orden de pago de tributos

La orden de pago de tributos (PR 413) pasa por tres puestos: Contabilidad la emite, Gerencia la aprueba
y Tesorería la paga. Un video por puesto, que siguen la misma orden (la del IGV, OPT-0001-2026), en este
orden sobre un banco recién preparado:

| Video (puesto) | Banco |
| --- | --- |
| `como-emitir-una-orden-de-pago-de-tributos` (Contabilidad) | recién preparado; deja por aprobar la del IGV. Fuera de cámara emite otra por la renta mensual, Gerencia la rechaza (para mostrar «Volver a emitir») y al final se anula |
| `como-aprobar-una-orden-de-pago-de-tributos` (Gerencia) | detrás del anterior; la deja en Tesorería. «Rechazar» se abre para mostrar que pide el motivo y no se envía |
| `como-pagar-una-orden-de-tributos` (Tesorería) | detrás del anterior; la deja pagada, con su egreso en «BCP soles» |

- Comparten `scripts/tributos-de-prueba.mjs`: si el video anterior no corrió, el que sigue hace fuera
  de cámara lo que falta, con la cuenta del puesto que lo hace.
- Los montos son inventados (S/ 3,450.00 y S/ 1,280.00) y la declaración y la constancia son PDF
  inventados, sin RUC ni número de formulario. En «Por decidir» y en la caja diaria los demás importes
  salen borrosos.
- Whisper oyó «pasa a En Tesorería» como «pasa en Tesorería» y «porque se paga» como «porque separe»:
  dicen «ya está en la pestaña En Tesorería» y «porque Tesorería paga». «Hasta que la apruebas» suena
  igual que «hasta que la pruebas»: dice «sin tu aprobación».
- El «antes» no se inventa: sale de la cabecera de la migración `20261230601000` (el tributo solo cabía
  como una OC del área, con proveedor y material).
- El aviso del vencimiento va a quien le toca el paso, no siempre a Contabilidad: el guion lo dice así.

El tributo que se compensa con retenciones (migración `20270116100000`) lo cierra Contabilidad sola y tiene
su video aparte, `como-cerrar-un-tributo-compensado-con-retenciones`: va sobre un banco recién preparado y se
detiene si ya hay órdenes. Al final nombra la cuenta de detracciones, que sí la paga Tesorería.

### El reloj del banco

La hora de una marca de asistencia la pone la base (`marcar_asistencia` usa `now()`), y la
demostración solo carga las marcas de hoy que ya pasaron. Para que la portería marque un ingreso a
las 07:52, uno tarde a las 08:14 y una salida a las 17:33 en una sola corrida, a cualquier hora
del día, el Postgres del banco se levanta con `libfaketime` leyendo su desfase de un archivo:

```bash
apt-get install -y libfaketime        # una vez por máquina
echo '+0' > /tmp/mw-reloj
su postgres -c "LD_PRELOAD=/usr/lib/x86_64-linux-gnu/faketime/libfaketime.so.1 \
  FAKETIME_TIMESTAMP_FILE=/tmp/mw-reloj FAKETIME_NO_CACHE=1 \
  /usr/lib/postgresql/16/bin/pg_ctl -D /var/lib/postgresql/16/main \
  -o '-c config_file=/etc/postgresql/16/main/postgresql.conf -c jit=off -p 5433 -k /tmp' \
  -l /var/lib/postgresql/pg-5433.log -w -t 120 start"

BANCO_RELOJ=/tmp/mw-reloj node herramientas/videos/scripts/reloj.mjs 07:30   # la base, a las 07:30 de hoy
BANCO_CLAVE='…' ./herramientas/banco/preparar.sh                              # hoy todavía no llegó nadie
BANCO_RELOJ=/tmp/mw-reloj node herramientas/videos/scripts/reloj.mjs real    # de vuelta a la hora real
```

Con `+0` en el archivo la base va a la hora real, y los demás videos no notan nada. Dentro de un
`capturar.mjs`, `relojDelBanco('07:52', pagina)` mueve la hora de la base y la del navegador, y
`relojDelBanco()` la devuelve. Solo se mueve la hora de hoy, nunca la fecha: la aplicación sigue
con el reloj real, y las dos tienen que estar en el mismo día. Es una herramienta del banco de
pruebas: nada de esto toca la aplicación ni una base que no sea la local.

**1. El guion.** `videos/<video>/guion.json`, empezando por el gancho. Cada
frase es un subtítulo; el vertical puede decir una versión más corta
(`"vertical": "…"`) o saltarse una frase (`"vertical": ""`). Se revisa antes de
seguir: después todo depende de él. Cada paso lleva sus `tomas`: qué captura
se ve y qué se resalta, y desde qué frase (`desdeFrase`). Una toma con
`"solo": "horizontal"` no sale en el vertical (el menú del monitor no existe en
el teléfono).

**2. Las capturas**, con el banco levantado (`herramientas/banco/README.md`) y
la aplicación en el puerto 3111:

```bash
BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-subir-una-cotizacion-con-varias-unidades/capturar.mjs horizontal
```

Cada corrida hace la tarea de verdad y deja su documento en el banco: se rehace
el banco (`preparar.sh`) antes de tomar las capturas otra vez, para que salgan
con el mismo número. Las capturas de la corrida anterior se quitan solas.

Cada video trae su `capturar.mjs`: entra con la cuenta `*.local@metalwork.test`
del puesto, hace la tarea de verdad en el banco y en cada paso guarda la
pantalla y **el lugar exacto de lo que se va a resaltar**. El zoom y el
recuadro salen de esos números, no se miden a ojo. Un renglón que ocupa todo
el ancho se resalta con `cenido(…)`, que toma solo lo escrito: así la cámara se
acerca y la letra se lee. `scripts/captura.mjs` se
niega a capturar fuera de `localhost` y corta todo lo que el navegador pida a
otra máquina: nunca se graba metalworkperu.app. Cada imagen queda con su huella
(sha256), y la revisión comprueba que las capturas son esas y que la copia con
que Remotion armó el video (`generado/publico`) tiene la misma huella: si se
toman capturas nuevas, se rehace desde la imagen.

Si la tarea pide subir un documento, se inventa ahí mismo con `pdfConTexto`
(nunca se copia uno real) y **sin RUC ni DNI**: en un video no sale ninguno,
tampoco de prueba. Una cotización no se entiende sin su total: los montos que
el video inventa se declaran con su moneda en
`abrir({ montosInventados: [{ moneda: 'USD', valor: 135000 }] })`, con las
mismas constantes con que se escriben. La revisión deja pasar esos y ningún
otro, admite hasta cuatro y falla si alguno declarado no sale en el video.

Si la pantalla misma trae un dato que el video no puede mostrar —la tarjeta de
Facturación pone el RUC del cliente, y el de demostración también cuenta—, se
tapa con `abrir({ tapar: (pagina) => pagina.locator('…') })`: sale borroso en
todas las capturas, sin mover nada de su lugar. La revisión lee las capturas
igual: si lo tapado todavía se lee, el video no pasa.

Cuando lo que hay que tapar es un trozo de un renglón (un importe entre varios,
un número de operación), `tapando(pagina, tomar, { dejar: [418.9] })` devuelve
un `tomar` que lo envuelve antes de cada captura y lo suelta después; el `tapar`
del video tiene que incluir `[data-tapar]`. `dejar` son los importes que el
video sí muestra, los mismos que declara en `montosInventados`.

Si la tarea solo existe en el celular (activar los avisos), el video sigue
siendo horizontal: `abrir({ telefono: true })` captura la pantalla de un
Android de 390 × 844 y la pone, tal cual, dentro de un marco de teléfono al
centro del lienzo del formato; los recuadros se llevan solos a su lugar.
`alPreparar(contexto)` pone en el navegador lo que el banco no tiene (la
aplicación instalada, el permiso, la suscripción) antes de abrir la página. Lo
que el sistema del celular dibuja (la ventana del permiso) no se puede
capturar: si el video lo muestra, es un dibujo del `capturar.mjs` y se dice así
al entregarlo (`videos/como-activar-los-avisos-en-tu-celular`).

**3. Todo lo demás, de una vez:**

```bash
node scripts/hacer.mjs videos/como-subir-una-cotizacion-con-varias-unidades
```

| Etapa | Qué hace | Deja |
| --- | --- | --- |
| voz | Edge TTS dice cada escena; Whisper mide cada palabra | `generado/<formato>/voz.wav`, `linea.json` |
| imagen | Remotion arma las escenas con la plantilla | `generado/<formato>/imagen.mp4` |
| mezcla | ffmpeg une imagen, voz y música | `salida/<video>-<formato>.mp4` |
| revisión | la revisión automática (abajo) | `salida/revision-<formato>.md` |

`--desde=imagen` (o `mezcla`, o `revision`) retoma sin repetir lo anterior. Sin
más, hace el horizontal; con `vertical` detrás de la carpeta haría ese (antes,
sus capturas con `capturar.mjs vertical`). Si la voz se sale de la duración del
formato o el gancho no cabe en 5 s, se detiene ahí: se corrige el guion.

**4. Verlo completo** y corregir. La revisión automática no reemplaza mirarlo.

**5. Entregar** el MP4 y el proyecto editable:

```bash
node scripts/empaquetar.mjs videos/como-subir-una-cotizacion-con-varias-unidades   # salida/<video>-proyecto-editable.tar.gz
```

Para ver y retocar una escena en vivo: `npm run estudio -- --props=…` con las
propiedades que usa `hacer.mjs` (guion, `linea.json` y `capturas.json`).

## La revisión automática

`scripts/revisar.py` mira el MP4 final y no deja pasar un video que falle:

- **Formato**: las seis partes y la voz del formato, tamaño, 30 fps, H.264 +
  AAC, duración, y el gancho en 5 s.
- **La voz contra el guion**: Whisper transcribe el video final y se compara
  palabra por palabra. Nada cortado ni cambiado: falla si faltan dos palabras
  seguidas en cualquier parte, o dos o más en una frase (una sola palabra mal
  oída se tolera y se anota).
- **Datos reales**: compara todos los cuadros y lee con OCR cada uno en que la
  imagen cambia (y por lo menos uno por segundo), y cada captura a su tamaño
  completo. Cada pantalla se lee de dos maneras: como texto suelto, de donde
  se toma todo, y como un solo bloque, de donde se toman las cifras (RUC, DNI,
  teléfono, monto con decimales) que tesseract se salta de la otra manera.
  Ante la duda, marca: toda serie de 8 u 11 cifras es un DNI o un
  RUC, y toda cifra con dos decimales es un monto. No puede aparecer un RUC,
  un DNI, un teléfono, un correo que no sea de prueba ni una clave, ni más
  montos que los inventados que declaró la captura. Y las capturas tienen que
  venir del banco local con una cuenta de prueba.
- **El sonido, medido**: la sonoridad del audio final (entre −17 y −13 LUFS),
  el pico (−1 dBTP como mucho) y ninguna muestra recortada; la música 25 dB
  por debajo de la voz; la calidad de la voz con DNSMOS, de Microsoft, que da
  una nota de 1 a 5 como la de una encuesta de oyentes (la voz sola, 3,5 o
  más; el audio final con la música, 3,2 o más), y un segundo oído (Whisper
  `small`) que anota dónde no oye lo mismo que el primero. Las palabras que el
  primer oído oye con poca seguridad también quedan anotadas, para
  escucharlas.
- **Subtítulos**: cada uno se busca en pantalla con OCR en su cuadro de entrada,
  y se compara con el momento en que su primera palabra suena en el video
  final (Whisper da la palabra y el volumen, el instante). El desfase no pasa
  de 0,3 s.

Las **capturas** se leen a su tamaño completo y ahí no se perdona nada: lo que
se lea una vez tumba el video. La única excepción, anotada en el informe y en
el veredicto para mirarla: ocho cifras que solo salen en la lectura en bloque y
que son un número de documento con su año («RQ-0015-2026», «9001-2026») que la
lectura suelta de esa misma captura muestra con su guion o su barra, con una
cifra cambiada como mucho («00152020», en el aviso de «Cómo autorizar los
insumos de un RQ»), o con las mismas cifras y un espacio en lugar de cada guion
(«RQ 0015 2026», en «Cómo comprar un RQ que Almacén no revisó»). Un DNI que la lectura suelta también lee, o que no se parece
a ningún número de documento de la captura, tumba el video igual. Todo lo que el video muestra del sistema sale de
ellas. En los **cuadros** del video la letra es chica y a medio fundido hay dos
pantallas encimadas, y el OCR se equivoca («90012026» por «9001-2026»,
«135,900.00» por «135,000.00»): cada cuadro marcado se lee dos veces más, al
doble y al triple de tamaño. Lo que sale igual en otra lectura es un dato y
queda como `DATO-…png` en `generado/<formato>/revision/`. Queda como
`dudoso-…png`, anotado y contado en el veredicto:

- lo que no se repite en otra lectura;
- el trozo de un monto inventado: con su moneda, el comienzo («US$ 13»); sin
  moneda, un comienzo cortado en una coma o en el punto («135»), o cualquier
  final con sus decimales («3,100.00» de «53,100.00»), porque el borde del
  encuadre y la letra chica se comen las primeras cifras. Por eso un
  «5,000.00» pintado junto a un «45,000.00» inventado queda como dudoso, no
  como dato: se mira. Esto vale solo en los cuadros: en las capturas no se
  perdona ningún trozo, y todo lo que el video muestra del sistema sale de
  ellas. Un monto con moneda distinto («US$ 5,000.00») no es un
  trozo;
- un monto inventado con una sola cifra cambiada («135,900.00» por
  «135,000.00»), que es lo que sale cuando una raya de la otra pantalla cruza
  un cero a medio fundido, **si no sale igual en las tres lecturas**: si sale
  igual al tamaño del video, al doble y al triple, es un monto pintado y tumba
  el video;
- un número suelto que las capturas muestran con un guion, una barra o un
  espacio que el OCR se comió («9001-2026» leído «90012026», «1. 10 KG» leído
  «1.10»). Ocho cifras partidas por un espacio no entran aquí: se marcan como
  DNI en la propia captura;
- diez cifras que parecen un teléfono y son, a medio fundido, un número de
  documento con su año que las capturas muestran («9702-2026» encimado leído
  «0197022026»: el documento con dos cifras sueltas pegadas como mucho), o una
  fecha que las capturas muestran con sus barras leídas como «1» o «7»
  («12/12/2026» leído «1211212026»).

El informe lista todas las lecturas dudosas, juntas por lo que se leyó y por
qué no se tomó como dato, con cada momento en que salen. Unas y otras se miran
antes de entregar: nada se da por bueno sin mirarlo.

La revisión se prueba en rojo con seis videos estropeados a propósito:

```bash
./scripts/probar-en-rojo.sh    # sobre el de la OT de cada unidad, ya hecho; una hora
```

Pinta un segundo un RUC y un monto con moneda; un DNI y un monto sin moneda;
un monto inventado con una cifra cambiada y otro monto sin moneda;
corre la voz 0,6 s; deja muda una frase, y sube el audio hasta recortarlo.
Sale con 0 solo si la revisión tumba los seis en el punto que toca. Se corre cada vez que se toca
`revisar.py`.

## Qué es fijo y qué cambia

| Fijo (la plantilla) | De cada video |
| --- | --- |
| `src/plantilla/tema.ts`: colores, letras, medidas | `videos/<video>/guion.json` |
| `src/plantilla/escenas.tsx`: las seis escenas | `videos/<video>/capturar.mjs` |
| `src/plantilla/piezas.tsx`: cabecera, ventana, rótulo, subtítulos | |
| `public/musica/base.m4a`: la música | |
| `scripts/`: voz, tiempos, mezcla, revisión | |

Los colores son los tokens de `src/app/globals.css` (azul #13467F y rojo
#FD0002 del Manual de Identidad), las letras son Jost y Arimo como en la
aplicación, y el logo se lee de `public/marca/` del repositorio. La música se
sintetiza con `scripts/musica.py`: no usa ninguna pista de terceros.

Cambiar la plantilla cambia **todos** los videos que se hagan después: se hace
a propósito, no de paso para un video.

## Lo que no se sube al repositorio

`node_modules/`, y de cada video `capturas/`, `generado/` y `salida/`: se
rehacen con los pasos de arriba. El `.tar.gz` editable sí los lleva.

## Licencia de Remotion

Remotion es gratis para personas y para empresas de hasta 3 empleados; una
empresa más grande necesita su licencia de empresa para usar Remotion
(<https://www.remotion.dev/docs/license>). Hay que revisarlo antes de seguir
haciendo videos con la plantilla de forma regular.
