---
name: diseno
description: Convenciones de interfaz de Metal Work — componentes, tema claro/oscuro, formato de fechas y moneda, patrones de formulario con useActionState y las trampas de hidratación. Usar antes de crear o tocar cualquier pantalla o componente.
---

# Diseño de interfaz en Metal Work

La aplicación la usa gente de taller con el teléfono en la mano y gente de
oficina con dos monitores. Cada pantalla se diseña para marcar y consultar
rápido, no para admirarla.

## Componentes que ya existen — no reinventarlos

En `src/components/ui/`:

- `Tarjeta`, `TarjetaCabecera` (con `titulo`, `descripcion`, `ayuda`,
  `acciones`), `TarjetaCuerpo`
- `Tabla`, `TablaCabecera`, `TH`, `TD`, `TR`, `SinDatos` (estado vacío con
  título y descripción)
- Una lista en el teléfono (390 px), de menos a más: la columna que no cabe
  lleva `hidden sm:table-cell` y su dato se repite en la primera celda dentro
  de `DetalleEnTelefono` (una tabla que solo esconde pierde el dato); si la
  fila lleva botones o un bloque largo, `<Tabla apilada>`: por debajo de 768 px
  cada fila pasa a ser una ficha, sin cabecera, y la celda con
  `data-rotulo="…"` muestra su rótulo encima (Carrocerías). En una apilada la
  columna que se esconde reaparece desde `md` o más, nunca desde `sm`. Los botones no se pintan dos veces —cada uno
  guarda su ventana y su envío—: por eso la ficha es la misma fila.
- `AccionesDeFila` para los botones de una fila: un renglón, lo que más se
  usa primero y con `contorno`, lo que casi nunca (desactivar, eliminar) al
  final y `fantasma`. Nunca apilados en un `space-y-*`. La columna lleva su
  ancho en la cabecera (`md:w-80`) para que quepan; no se fuerza con
  `flex-nowrap`, que corre la tabla cuando aparece un aviso. El estado de la
  fila («Inactivo») va junto al nombre, no entre los botones: ahí mandaba
  «Reactivar» a otro renglón. Lo de
  desactivar y eliminar es **provisional**: DKS decidió que vayan dentro de
  un menú «⋯» de la fila (decisión 6 del plan de orden y diseño), y ese menú
  todavía no existe. Desde la entrega 7 (2026-11-27) ningún botón de pantalla
  lleva `contornoPeligro` (anular, quitar, dar de baja, borrar el borrador): el
  rojo queda para el botón que confirma dentro de la ventana. Solo lo conservan
  las decisiones («Rechazar» de Aprobación y de la OT por revisar, «No
  autorizar» del metrado) y el envío directo de «Dejarla sin nadie». `probar-orden-barrido-final.mjs` lo
  mira en el menú entero de cada puesto. Si los botones vienen de un componente con su propia caja
  (`AccionesCompra`, `AvanceServicio`, `ControlesVehiculo`,
  `AccionesProveedor`, `AccionesEquipo`), su caja va `contents` para que entren al renglón, y
  quien lo usa lo envuelve en `AccionesDeFila` (también en el encabezado de
  una ficha). Lo de una vez que viene dentro de ese componente («Anular» de la
  OS) se pide en un segundo llamado, al final. En el monitor, si la columna de
  acciones se come la primera, la primera lleva su ancho (`md:w-1/4` en las
  OC): sin eso las filas crecían un 21 % (entrega 4, 2026-11-26). El ancho
  de la columna de acciones se da solo a quien tiene botones
  (`emite ? 'md:w-80' : ''`): a Gerencia, que consulta, le dejaba 384 px
  vacíos. Un aviso dentro del renglón (`basis-full`) lleva `order-last` y
  `md:text-right`: con `contents` caía entre dos botones y partía el renglón.
  Entre 768 y 1279 px (una laptop de 1366 con el zoom de Windows) la tabla
  con todas sus columnas se salía de costado y los botones iban uno por
  renglón: las columnas de consulta («Para», «Comprobante», el contacto)
  aparecen desde `xl:table-cell` y hasta ahí bajan a la primera celda
  (`xl:hidden`). Si ni así cabe —las siete columnas de las OC y las ocho de
  las Facturas de Adquisiciones piden más de 1 100 px—, hasta 1279 px va la
  ficha del teléfono (`xl:hidden`) con cada parte rotulada (`ConRotulo`,
  de `src/components/ui/con-rotulo.tsx`, dentro de un `<dl className="grid
  gap-x-4 gap-y-3 sm:grid-cols-2">`), y la tabla aparece desde
  `xl:block` con lo de consulta bajo la celda vecina hasta
  `min-[1440px]:table-cell`, o hasta `min-[1700px]:table-cell` si con un
  dato largo tampoco cabe a 1440 ni a 1536 (las Facturas, con un código
  interno de 19 letras; entrega 6, 2026-11-26). Una línea de dinero no va
  entera en `whitespace-nowrap`: cada pieza sí («S/ 12,345.00», «pagado
  45 %»), y la línea se parte entre ellas. Lo que baja de una columna dice
  lo mismo que la columna, también cuando no hay nada: «Sin captura del
  banco» y «Cuadra con el banco», no un hueco (Caja diaria). Y la ficha
  lleva todo lo de la fila: el total de cada OC iba en su celda y se perdió
  al pasar a ficha hasta que lo vio el auditor. El ancho se mide en la tarjeta, no en la página
  (`caja.scrollWidth - caja.clientWidth`), y con los datos más largos que
  haya: la tabla que cabe justo hoy se sale mañana.
- **Un aviso que se repite en casi todas las filas deja de avisar** (hallazgo
  4 del plan de orden y diseño; entrega 5, 2026-11-26). «Confirmar unidad» iba
  en ámbar en 572 materiales en producción (298 en el banco local) y los cinco
  puntos de Diseño, en cinco casillas vacías, en casi todos los códigos (188 de
  191 en el banco). Va a un filtro con su cuenta arriba («Unidad por confirmar
  (N)», «Sin planos, materiales ni etapas de Diseño (N)») y la fila lo dice en
  letra suave, sin color ni casillas
  (`LineaLoQueDebeDiseno` lo hace sola cuando no hay nada hecho; conserva los
  `data-punto`). El color y la insignia quedan para la fila que es la
  excepción. `PastillaFiltro` admite una opción con otra `clave` de URL
  (`{ valor: 'unidad', clave: 'ver' }` en Materiales) para sumar ese filtro al
  grupo que ya existe.
- `SinDatos` tiene dos tamaños: el grande es para la lista que es el trabajo
  de la pantalla; `compacto` para la bandeja que comparte pantalla con otras
  (lo pendiente del Kardex). No se escribe el vacío a mano con un `<p>`: la
  entrega 7 cambió cincuenta («Todavía no hay planos…», el costo de la OT,
  Costeo, los avisos, las pestañas de la OT, Carrocerías); el título sin punto
  y lo que explica en `descripcion`. Quedan a mano a propósito las notas que no
  son una lista vacía sino el porqué de un botón o de un paso (Pagos de
  oficina, «Responsables por plano», las facturas que «van abajo») y los
  vacíos con ícono de Tesorería y Contabilidad (por cobrar, caja diaria, por
  pagar, pagos de servicio, facturación), que dicen qué falta con su dibujo.
- `Campo` (etiqueta + ayuda + requerido), `Entrada`, `Seleccion`, `AreaTexto`
- `ElegirArchivo` para todo archivo que se elige en un formulario, nunca
  `Entrada type="file"`: el botón del navegador sale en su idioma («Choose
  File»), corta el nombre y no dice qué pide. Saca del `accept` qué pide
  («Elegir el PDF o la foto») y con `hastaMb` dice el tope y avisa si el
  archivo pasa; el tope ya no se repite en la `ayuda`. Es el mismo en todo
  lugar que pide un documento (DKS, 2026-10-21), también donde se lee o se
  sube apenas se elige: la pantalla le pasa `archivo` (el que guarda),
  `aviso` (por qué no sirvió: no se pudo leer, el rechazo de la subida, o
  «Falta…» al enviar sin él, con el foco en el campo) y `estado` («Leyendo
  el Excel…», «Subiendo…»). Con `archivo` el campo se vacía solo al tocarlo,
  para poder elegir el mismo otra vez: la pantalla no vacía `value`. Antes
  de guardarlo en el estado, `await revisarArchivo(...)` dice si sirve (tipo,
  vacío, tope y la firma de PDF, Excel o Word por dentro), con las mismas
  palabras que el campo; se calcula antes del `setArchivo` para que no
  parpadee el aviso del anterior. Dice «toca» en el teléfono y «haz clic»
  con ratón (`pointer-fine:`): una prueba con Chromium sin `hasTouch` lee
  «haz clic». Donde el documento ya está puesto, el campo no aparece vacío
  como si faltara: «Cambiar el PDF» en la cabecera lo abre, y «No cambiarlo»
  lo cierra. Con `archivo` y `required`, el campo traba el envío también si
  el archivo no sirve: el navegador revisa en el orden en que se ven y no
  salta al primer campo vacío de abajo con el rojo fuera de la vista. Con dos
  documentos del mismo nombre, se distinguen por la hora (la nota, el
  `aria-label` de «Quitar» y su confirmación), y al quitar uno el foco vuelve
  a la tarjeta. Un campo opcional sin `archivo` lleva «Quitar» con el elegido
  (la OC directa decía «Quítalo» y no había cómo): vacía el campo, la
  pantalla se entera por su `onChange` con «nada» y vacía lo que leyó; el
  obligatorio no lo lleva, se cambia eligiendo otro. Lo único aparte es `SelectorFotos` (avance, vehículos,
  reportes, trabajos): varias fotos a la vez, cada una con su miniatura, su
  subida y su «Reintentar», HEIC y achicadas en el teléfono, cámara y
  galería. Habla igual: formatos y tope antes de elegir, el motivo con las
  mismas palabras, y con ratón una sola entrada («Elegir fotos»).
- `Boton` (`variante` primario/secundario/peligro, `tamano`, `cargando`)
- `Insignia` y `Punto` con `tono` (exito/aviso/peligro/neutro), `Progreso`
- `VisorDeArchivos` (`src/components/archivos/`, montado una vez en el marco)
  abre los PDF, las fotos y los DXF encima de la pantalla, sin otra pestaña
  (DKS, 2026-12-23). **No se llama: se deja un enlace normal**
  (`<a href target="_blank" rel="noopener noreferrer">`) y el visor toma el
  clic si el `href` es de Storage o de una ruta de
  `src/lib/dominio/archivos.ts` (`RUTAS_DE_ARCHIVO`: una `route.ts` nueva que
  devuelve un archivo para ver se suma ahí, y `archivos.test.mjs` avisa si
  falta). Así Ctrl y clic, el dedo sostenido y un teléfono sin JavaScript
  siguen abriendo el archivo. Lo que se le dice con atributos: `data-visor-nombre`
  («Plano P-01 · Chasis», no «Abrir PDF») y `data-visor-detalle`; en la caja que
  los junta, `data-visor-grupo="Para pagar"` para pasar de uno a otro (vacío, si
  «1 de 4» basta); `data-visor` si el visor no lo reconoce solo;
  `data-visor-archivo` con el nombre del archivo donde puede ser un Excel o un
  Word, que bajan; y `data-abrir-aparte` en el que tiene que ir a otra pestaña.
  El enlace se firma para ver, sin `bajarComo`: con él bajaba («Ver escaneo
  firmado» en Vehículos). El vencido se firma otra vez pidiendo la página
  aparte, nunca refrescando la que está abierta: se llevaba lo escrito en la
  ventana del pago. El que dice
  «Descargar…» se descarga. El ícono es el del archivo (`FileText`,
  `ImageIcon`), no `ExternalLink`. Una lista de DXF lleva `MiniaturaDxf`, que
  dibuja cada pieza al llegar a la vista. `VisorDeDocumentos` (lista con la
  vista previa al lado, en la OT) usa lo mismo y en el teléfono abre de frente.
- `SeccionDesplegable` (una tarjeta que se abre: «Agregar una etapa», lo
  pagado, la configuración que se toca poco) y `Pliegue` (el chico, dentro de
  una tarjeta o un formulario: «Ver los días», «Revisiones anteriores», una
  categoría de la ficha; `enCaja` lo enmarca). Los dos con el chevron a la
  derecha y 44 px para el dedo; `abierta` decide solo cómo sale la sección al
  cargar, y `Pliegue` pasa los `data-*` que buscan las pruebas. No se escribe
  un `<details>` a mano para eso: el 2026-11-25 había quince, cada uno con su
  triángulo y su alto (de 20 a 44 px). Lo que queda a mano son **filas que se
  abren** con un resumen de varias líneas (Planillas, Costeo por código, el
  historial de la cotización, los insumos del RQ) y el «Corregido N veces»,
  una traza de una línea dentro de una celda, no pliegues.
- `TarjetaConMas` (`src/components/ui/tarjeta-con-mas.tsx`) para la lista larga
  cuya ficha en el teléfono pasa de media pantalla: sale con lo que se compara
  de una a otra y «Más» abre el resto en el sitio; desde 640 px va entera y sin
  botón. Cada parte que espera lleva `DETRAS_DE_MAS`
  (`detras-de-mas.ts`, aparte porque una constante de un archivo de cliente no
  le llega a la página del servidor), también la que no es una fila entera. Lo
  atrasado no espera a «Más». La de Códigos internos medía 6 890 px con once
  códigos y quedó en 4 450 (2026-12-23). El `data-codigo` va en el `<article>`,
  no en el enlace, que lo cubre con su `::after`: para tocarlo en una prueba se
  busca `[data-codigo="…"] a`.
- `FiltrosPlegables` para los filtros que se tocan poco (fechas, área, pago, el
  reporte por periodo): en el teléfono van bajo un botón que dice qué hay
  dentro y cuántos están puestos («Pago, fechas y reporte (1)»), y desde 768 px
  se ven siempre. La búsqueda y las vistas de todos los días quedan fuera. Con
  uno puesto sale abierto; con un aviso adentro, `abierto` (2026-12-23).
- **Lo que una cifra o una pastilla cuenta es lo que se ve al tocarla.** Un
  filtro nuevo manda también en la línea «N órdenes: …», en el reporte por
  periodo y en el enlace de la cifra del Dashboard; y dos filtros juntos se
  cuentan uno dentro del otro (los estados de Equipos, dentro de la categoría).
  Si la búsqueda no encuentra nada por el filtro puesto, se dice y se ofrece
  «Verla»: «Ninguna orden con ese filtro» decía que la orden no existía
  (auditoría del 2026-12-23; `probar-lo-que-cuenta-es-lo-que-se-ve.mjs`).

Estructura: `EncabezadoPagina` (migas, título, descripción, ayuda, acciones) arriba
de toda pantalla; las secciones de un documento (la OT, el código interno) van
en `SeccionesDelDocumento`, una fila de pestañas con `?vista=` en la URL, la
misma en el monitor y en el teléfono (`ordenes/[id]/pestanas.tsx`,
`codigos-internos/detalle/page.tsx`), y cada pestaña carga **solo sus datos**
en el server component. Hasta la entrega 2 del plan de orden y diseño
(2026-11-25) la OT colgaba sus secciones de la barra lateral del monitor y el
código interno las ponía en pastillas que en el teléfono eran una lista
desplegable: dos formas de moverse dentro de un documento. La fila va
arriba, bajo el encabezado: bajo las cifras del código interno empezaba a
1 028 px en el teléfono y nadie sabía que había secciones. La fila va
`pegada`: se queda bajo la barra al deslizar, porque una sección de la OT
mide hasta 3 000 px en el teléfono, y `globals.css` reserva su alto con
`scroll-padding` para que el foco no quede debajo. Si entre la fila y la
sección hay algo que vale para todas (las cifras del código), cada `href`
baja con `#seccion-elegida` a donde empieza la sección. Ni la OT ni la ficha
del código de Diseño lo llevan: su fila va casi arriba y volver al principio
deja a la vista de quién es lo que se mira y la sección. La pestaña
elegida se trae a la vista solo de costado: `scrollIntoView` movía también
la página y entrar era caer a media pantalla. Cuánto hay en cada sección va en
su pestaña (`cuenta`: «Planos 2», «Etapas 1 de 3»), no en una fila de cifras
entre la pestaña y su contenido: la ficha del código de Diseño tenía la OT,
tres cifras y «Lo que Diseño entrega» encima de unas pastillas, que en el
teléfono empezaban a 1 185 px, y entrar por Planos, Materiales, Etapas o DXF
mostraba la misma primera pantalla (2026-12-23). Lo de la unidad que sirve en
todas va en dos renglones bajo la fila, y lo largo, al final, con un enlace que
baja hasta ahí si falta algo.

## La escala de separaciones

Seis medidas y nada más; lo que cae entre dos se lleva a la más cercana. Se
aplica pantalla por pantalla al ordenarlas (entregas 3 a 7 del plan), no de
una vez.

| Entre | Medida | Clase |
| --- | --- | --- |
| El encabezado de la página y lo primero | 24 px | `mb-6` de `EncabezadoPagina`, ya puesto |
| Bloques de la pantalla: tarjetas, bandejas | 20 px | `space-y-5` en el contenedor de la página |
| La fila de secciones de un documento y su contenido | 16 px | `mb-4` |
| Grupos dentro de una tarjeta, y su borde | 16 px | `space-y-4`, `p-4` |
| Campos de un formulario, filas de una lista suelta | 12 px | `space-y-3`, `gap-3` |
| Piezas de una misma fila: ícono y texto, botones | 8 px | `gap-2` |
| Un rótulo y su dato | 4 px | `space-y-1`, `mt-1` |

Un `space-y-6` o `space-y-8` entre tarjetas, o un `mt-*` suelto para
separar una tarjeta de la anterior, es la señal de una pantalla sin ordenar.

## El orden de una pantalla de trabajo

De arriba abajo: el encabezado; los botones, lo de todos los días primero y
lo de una vez al final; **lo que espera a quien entra** (bandejas de
pendientes); y recién después lo que se consulta (tableros, filtros, el
historial). En el Kardex el tablero y los filtros iban arriba y lo pendiente
empezaba a 1 230 px en el teléfono (revisión del 2026-11-25). Una regla que
solo explica va detrás de la «i», aunque esté dentro de una tarjeta que es
enlace: la tarjeta se cubre con el `::after` del enlace y la «i» queda encima
(`almacen/kardex/page.tsx`, «Los cuatro almacenes»). Y si los filtros quedan
debajo de lo pendiente, al filtrar hay que llevar la vista hasta ellos: cada
cambio de URL devuelve la página arriba y parece que el toque no hizo nada
(`almacen/kardex/ir-a-la-consulta.tsx`).

El Dashboard sigue el mismo orden: «Te toca» primero, con una fila por
cuenta de `pendientesGlobales` (las mismas de los globos del menú), en el
orden del menú del puesto y con el enlace a donde se atiende; después las
cifras, en filas llenas (`COLUMNAS_DEL_MONITOR`), y al final, en el teléfono,
«Tus módulos». Hasta el 2026-11-25 lo pendiente era una cifra más entre ocho
o diez y no llevaba a su lista (decisión 4 del plan de orden y diseño). Una
cuenta nueva en `pendientesGlobales` sale sola en «Te toca»: su `texto` es lo
que se lee, así que dice qué espera, no qué hacer. La fila es de la pantalla
de su cuenta (`pantalla`, la que lleva su globo en el menú), aunque el enlace
afine adónde ir: con ella se nombra y se ordena la que lleva a un código o a
un mes (la del V°B° de Supervisión salía con un punto, sin módulo y al final).
Lo que es de la persona y se atiende en una pantalla que su menú no trae
(`DE_CUALQUIER_PUESTO`: el paso que otra área espera de su puesto, en «Entre
áreas») va al final con el nombre y el ícono del catálogo
(`moduloDelCatalogo`), y la cabecera de la tarjeta, que solo cuenta
pantallas cuando lo pendiente va en más de una, dice entonces cuántas van
«fuera de tu menú» (2026-12-16).

## Jerarquía de las pestañas de la OT

Toda pestaña de la OT se lee de arriba abajo en el mismo orden, para que la
gente sepa dónde mirar sin aprender cada pantalla:

1. **La cabecera de la OT, idéntica en todas**: `CabeceraDeOrden`
   (`ordenes/[id]/cabecera-orden.tsx`) con número, estado, cliente, acciones,
   avisos y franja de avance. Una ruta aparte (como `/planos`) la usa igual; no
   se arma otra. En el teléfono, fuera del Resumen, va corta: el avance y la
   entrega en un renglón, y la OC, la cotización y qué la mueve después se leen en
   el Resumen (qué la entrega, también en Entrega). Con todo en cada pestaña, la
   sección empezaba casi al final de la pantalla y cambiar de pestaña parecía no
   hacer nada (2026-12-23). Lo que está vencido o pasa la entrega se queda.
2. **Dónde está y qué falta**: el siguiente paso, lo observado que le toca a
   quien mira y las cifras de la pestaña.
3. **El trabajo de la pestaña**: la acción principal y la lista con la que se
   trabaja.
4. **Para consultar**: datos de referencia, configuración que se toca poco
   («Personas que elaboran los planos», la merma), historial
   y notas. Siempre al final.

Lo que la OT ya no guarda porque se lleva por el código interno (materiales,
planos, taller) no sale en ceros ni con «todavía no hay»: va `EnSuCodigo`, que
dice dónde está y quién lo carga, con el enlace a la pantalla del código que ese
puesto sí abre (`enlaceDelCodigoPara`: Diseño, Códigos internos o Seguimiento;
sin ninguna, el texto solo). Lo que la OT trae de antes sigue debajo, cerrado y
sin «Vencida» ni «Toca ahora», que nadie va a atender ahí (2026-12-23).

Una sola columna de lectura. Dos columnas solo para bloques del mismo nivel
(Cliente | Datos del trabajo), nunca para mezclar niveles: la rejilla de dos
columnas del Resumen dejaba las etapas al fondo y con un hueco al lado, debajo
de los datos del cliente (2026-10-01). Crear lo que todavía no existe es el
trabajo de la pestaña y va arriba; corregirlo cuando ya existe se ofrece como
botón en la cabecera de su tarjeta y cambia la lista por el formulario (las
etapas: «Editar o agregar etapa»), no como otro bloque metido en la lista. Si un
aviso remite a otro bloque, lo enlaza con un ancla en vez de decir «arriba» o
«abajo».

## El tema

Tres reglas y nada más, en `globals.css`:

1. Los colores son variables (`--texto`, `--superficie`, `--borde`,
   `--acento`, `--exito`, `--peligro`, `--aviso`, cada uno con su `-suave`).
   Ningún componente escribe un color hexadecimal.
2. El modo se decide por `data-theme` en `<html>` más `prefers-color-scheme`;
   el interruptor tiene tres estados (claro/oscuro/sistema).
3. La marca tiene dos variantes de logo (`logo-metal-work.png` para fondo
   claro, `-claro.png` para fondo oscuro) y el CSS las intercambia con
   `.marca-en-fondo-claro`/`.marca-en-fondo-oscuro` — no duplicar la lógica.

## Fechas, números y moneda — la trampa de hidratación

**Todo formateo pasa por `src/lib/format.ts`.** Nunca `toLocaleDateString`
suelto. Razones aprendidas a golpes:

- La zona está clavada a `America/Lima`; sin eso el servidor y el navegador
  discrepan y React marca error de hidratación en cada pantalla con fechas.
- `espaciosNormales()` normaliza U+202F/U+00A0 que Intl mete antes de
  «a. m.» y que también rompen la hidratación.
- Una fecha `YYYY-MM-DD` (sin hora) se reordena **como texto**
  (`SOLO_FECHA`), no se convierte a Date — convertirla la corre un día.
- Moneda con `moneda(valor, 'PEN' | 'USD')`; cantidades con `cantidad()`;
  números tabulares llevan la clase `tabular`.

Los enums no se muestran crudos: cada uno tiene su mapa de etiquetas en
`src/lib/dominio/estados.ts` (`definir(ESTADO_OT, valor)` devuelve etiqueta
y tono). Si aparece un texto `CREDITO_30` en pantalla, falta su mapa.

## Formularios

- **Un formulario que escribe se envía con `useEnvio`** (`src/lib/envio.ts`):
  `<form onSubmit={alEnviar}>` y `<Boton type="submit" cargando={enviando}>`.
  El resultado es `ResultadoAccion<T>` de `src/lib/acciones.ts`; el error va
  en un `<p role="alert">` local, y lo que pasa al salir bien —cerrar la
  ventana, avisar, navegar— en el `alTerminar`, que es un evento.
- **Prohibido `<form action={fn}>` con un `useState` para «enviando».** La
  función de un `<form action>` corre dentro de una transición, y React 19 no
  pinta lo que cambia adentro hasta que la acción termina: el botón no se
  desactiva, cada toque de más queda en cola y el registro entra dos o tres
  veces. Pasó con dos contactos iguales y con un reporte de flota que entró tres
  veces con un segundo de diferencia (2026-09-09). La primera vez se culpó al
  tiempo entre el clic y el repintado, y el `if (enviando) return` que se puso
  no sirvió de nada: diecinueve formularios tenían el mismo defecto. Tampoco
  sirve el `isPending` de una transición que solo se prende para el refresco,
  después de la acción. Y React vacía un `<form action>` al terminar aunque
  haya fallado: lo escrito se perdía con el primer rechazo.
- **Se comprueba tocando, no leyendo:** `herramientas/recorrido/doble-toque.mjs`
  (en la nube, la misma prueba dentro de un `probar-*.mjs`) toca «Registrar»
  tres veces con un texto que el servidor rechaza, y tiene que dar un envío, el
  botón desactivado y el texto todavía en el campo.
- `useActionState` sí desactiva su botón a tiempo, pero también vacía el
  formulario tras un rechazo. En formularios largos o del taller, `useEnvio`.
- **El cursor vuelve a donde está el problema después del rechazo**, con
  `useCursorAlRechazo` (`src/lib/envio.ts`): al campo que lo causó, o al aviso
  (`tabIndex={-1}`) si no es de un campo. No se llama a `focus()` dentro del
  `alEnviar`: mientras envía, el `<fieldset disabled>` no acepta el foco y se
  pierde sin aviso (el banco de Administración lo vio el 2026-10-22). Por lo
  mismo, `Ventana` da por enfocable solo lo que no está `:disabled` —un campo
  dentro de un `fieldset disabled` no lleva el atributo propio— y, si ningún
  campo toma el cursor al abrir, se lo queda ella: la que se abría trabada
  dejaba el cursor detrás, sin Escape y con el tabulador por la página
  (vigesimoctava).
  El error de un campo (un número que ya existe) va en el `error` de su
  `Campo`, que lo marca `aria-invalid`, y no se repite en el aviso de abajo; el
  de un archivo («Falta el PDF»), en el `aviso` de su `ElegirArchivo`. Llevar
  el cursor a un campo que no dice nada deja a la persona sin el porqué.
  Tras un envío bien hecho que rehace el formulario sin ventana (el documento
  del tablero de la OT), el cursor va al primer campo del siguiente cuando
  deja de estar trabado, no dentro del `alTerminar`: el botón que lo tenía
  desaparece y caía a la página. Si lo que se rehace es el botón que abrió la
  ventana (otra llave, como el pago de la planilla), ponle
  `data-cursor-vuelve="<nombre>"` y `Ventana` lleva el cursor al único que
  quede con esa marca. Solo al que se rehace igual: un «Anular pago» por fila
  con esa marca mandaba el cursor al de otra persona (decimonovena). Un aviso
  de «listo» de un formulario que se rehace (`key`) va fuera de él y siempre
  puesto (`role="status"` vacío): el que nace ya con su texto no se anuncia.
  Se vacía en el `onSubmit`, antes de `alEnviar`, no dentro de la acción: ahí
  corre en la transición, no se pinta, y el segundo «Documento adjuntado»
  idéntico no se anunciaba (vigésima). Su `<p>` lleva `key` del envío.
- **Una pantalla que ya no es de la sesión queda entera debajo de una traba**
  (vigésima a vigesimosegunda): si en otra pestaña entró otra cuenta,
  `CuentaDeLaPestana` abre un `<dialog>` modal por encima de todo —también de
  la `Ventana` abierta—, con el puesto de las dos cuentas (y el nombre si son
  del mismo puesto), el cursor en el aviso y solo «Recargar la pantalla». Dice
  primero lo que conserva lo escrito (volver a entrar con la primera en la otra
  pestaña) y que recargar lo pierde. Escape no la cierra. El aviso no lleva
  `aria-describedby`: ya tiene el cursor, y con los dos se leía dos veces. Ni
  pinta anillo: es texto donde la traba pone el cursor, no un mando, y la regla
  global de `:focus-visible` respeta `outline-none` (`globals.css`,
  vigesimotercera). Lo de detrás no se
  toca ni se pierde: si la primera cuenta vuelve, se destraba con lo escrito,
  el cursor vuelve donde estaba y se anuncia («Volvió la cuenta de…»). Lo de
  detrás que cambió con la traba puesta —el aviso de una cadena que terminó en
  ese rato— no lo leyó nadie: si el cursor vuelve donde estaba, el anuncio lo
  suma («Mientras tanto: …»); si no puede —la ventana se cerró, el botón tocado
  sigue apagado—, el cursor va a ese aviso, como `AvisoEnfocado`, y el anuncio
  no dice «puedes seguir donde estabas» (vigesimocuarta). Los otros que
  cambiaron (hasta tres: la OS emitida, cuando el que falló es su contrato) los
  suma el anuncio sin repetir el que lee el cursor. Un aviso solo para el
  lector (`sr-only`, un píxel al fondo) no recibe el cursor —la página saltaba
  al fondo—: dice dónde se ve con `data-se-ve-en`, el id del mando visible (el
  botón de la caja), y el cursor va ahí. Si lo enviado lleva a la pantalla que
  sigue, el anuncio dice «Se abre la pantalla que sigue a lo que enviaste.» en
  vez de mandar al cursor a lo que se va (vigesimoquinta). Antes la
  traba iba en el pie de cada ventana: dejaba fuera las que no lo usan, los
  botones de la pantalla y la ventana de una pregunta. Mientras dure, la
  pantalla no se refresca sola (`RefrescoAlVolver`), ni tras un envío que salió
  antes del cambio, ni lleva a la pantalla que sigue: lo hace cuando vuelve la
  cuenta (`refrescarSiEsDeLaPestana`, `navegarSiEsDeLaPestana`). Refrescar con
  la otra sesión pintaba su pantalla y se llevaba la traba sin que nadie
  recargara (vigesimotercera). Recargar con una cuenta
  sin permiso lleva a `/sin-permiso`, que dice con qué cuenta está la sesión y
  ofrece «Salir y entrar con otra cuenta».
- **Las notas de lo que entró se dicen una vez** (`contarLoQueEntro`): varias de
  la misma clase van en una frase con su plural; lo que salió de esta pestaña a
  nombre de otra cuenta, con su número y el puesto de quien tenía la sesión, y
  su nombre si es del mismo puesto que quien lee (`comoSeNombra`), como en la
  traba: «a nombre de Logística», dicho a otra persona de Logística, no decía
  quién fue (vigesimoquinta).
- **Una cola de fotos se corta con la traba** (`SelectorFotos`): cada foto mira
  la sesión antes de subir, no solo la primera. La que se cortó y las que
  esperaban quedan en la lista con «Reintentar» y su vista previa, y se achican
  al reintentar; antes, las que seguían en la cola subían a nombre de la cuenta
  que entró y volvían con «No tienes permiso», que no era cierto. Quitar con ✕
  una foto que todavía sube, o cerrar la ventana mientras sube, la quita en
  cuanto termina: quedaba en Storage sin fila que la nombrara (reporte diario,
  «Reportar» de un trabajo sin orden, «Reportar día», vigesimotercera).
- **Una foto subida se quita solo cuando se sabe que nadie la va a nombrar**
  (`useFotosDelEnvio`, en toda ventana que sube fotos al elegirlas: «Reportar»,
  «Registrar avance», «Reportar día», el ingreso y la salida del vehículo). Se
  quita al cerrar sin enviar, tras un rechazo de la base con la ventana ya
  cerrada, y si el registro entró sin ella o ya había entrado la primera vez.
  **Si no se sabe cómo terminó** —no llegó la respuesta, el servidor cayó—, **se
  queda**, también al cerrar después: el registro pudo entrar con ella, y
  Storage solo protege la que una fila ya nombra. Una pausa ciega antes de
  quitarla borraba la foto de un reporte que sí entró si el servidor tardaba;
  una foto suelta no la ve nadie, un reporte con su foto borrada sí
  (vigesimosexta). Cerrar mientras se envía deja las fotos con ese envío: quitarlas
  en el acto hacía que la base rechazara el ingreso del vehículo («La foto 1 no
  terminó de subir…») sin que nada lo dijera. Lo de cada envío va con él, no con
  la ventana —volver a abrirla mientras el anterior seguía en camino lo
  soltaba—. **Mientras siga en camino, el botón que abre la ventana gira y no
  la abre** (`Boton ocupado`, que no suelta el cursor: apagado, la ventana no
  podía devolvérselo al cerrarse), y al lado se dice que sigue enviándose
  (`EstadoDelEnvio`): la ventana vuelta a abrir salía vacía, con «Registrar»
  girando sin decir por qué, y tapaba el «Reporte registrado.» del primero
  (vigesimoséptima). Ese «sigue» es el `sigue` del hook, que se apaga cuando la
  acción contesta, no el `enviando` de `useEnvio`: ese sigue encendido mientras
  la página se pone al día tras el ok, y «se sigue enviando» asomaba junto al
  verde (vigesimoctava). El botón sí gira, sin texto al lado, mientras dura esa
  puesta al día (`ocupado={sigue || (enviando && !abierto)}`): la ventana abierta
  entonces salía trabada y girando. Mientras `sigue`, el botón lleva
  `aria-describedby` con el `idDelEstado` del hook, y la región de
  `EstadoDelEnvio` está siempre montada (vacía, `sr-only`): la que nace con su
  texto no se anuncia, y al llegar al botón el lector decía «no disponible» sin
  el porqué. En una fila con varios botones que abren ventanas (el vehículo:
  salida, arenado y anular), cada envío lleva su hook y su `EstadoDelEnvio`, y
  todos los botones giran mientras cualquiera siga: la anulación cerrada en
  vuelo cerraba al contestar la ventana de la salida abierta entretanto. Si la
  misma ventana se pinta dos veces (la tarjeta del teléfono y la fila del
  monitor de la orden), las dos comparten el envío con una `clave`
  (`useFotosDelEnvio(bucket, clave)`, y el aviso verde con
  `useEstadoCompartido`): al girar el teléfono, el botón a la vista no sabía del
  envío en camino (vigesimoctava). El verde de esas ventanas («Reporte
  registrado.», «Ingreso registrado…», «Avance del día reportado.») también está
  siempre montado (`className={aviso ? '…' : 'sr-only'}`): cerrada en vuelo, es
  lo único que dice que entró, y el que nacía con su texto no se oía. En
  «Reportar día» el aviso es de la actividad (`reportar-dia:<id>:aviso`), no del
  día: al entrar el de hoy, la página cambia el botón por «Corregir el de hoy» y
  «Otro día», y `useEstadoCompartido` le deja el valor al que monta en la misma
  pintada; el verde duraba 0,3 s (vigesimonovena). Cómo terminó se dice ahí mismo: «El reporte que se estaba
  enviando no se registró: …», o, si no se sabe, «…: No llegó la respuesta…»;
  si ya había quedado la primera vez, sin rojo y diciendo que lo cambiado al
  reenviar no se guardó. Desde una pestaña de antes del último despliegue (la
  acción ya no existe en el servidor), «no se registró» y que hay que recargar,
  no «revisa la conexión»; sus fotos se quitan, también las de la ventana
  abierta, y la ventana pide elegirlas otra vez (lo de toda la pestaña, en el
  punto que sigue). **Mientras se envía, la ventana traba sus campos y el
  selector de fotos** (`fieldset disabled`, con el pie fuera para que
  «Cancelar» siga): una foto elegida entonces no iba con el registro y se
  quitaba sin aviso, y la ✕ quitaba de Storage la que el envío nombraba. El
  envío vive con la ventana, no dentro: la `Ventana` desmonta lo suyo al
  cerrarse, y un `useEnvio` adentro se llevaba el rechazo con él. Ningún
  borrado de Storage sale del navegador con la sesión de otra cuenta, que
  vuelve vacío y sin error: `quitarConLaCuenta` lo deja para cuando vuelva, y
  donde el vacío se lee (`quitarSiSuelto`, `quitarConEstaCuenta`) la cuenta se
  mira antes.
- **Una pestaña de antes del último despliegue no se recarga sola, y lo dice
  arriba** (vigesimonovena a trigesimosegunda). En esa pestaña `router.refresh()` no
  repinta: recarga el documento entero (Next ve otra compilación), y se llevaba
  lo escrito y dejaba suelta la foto ya subida del reporte diario. Las acciones
  **casi siempre conservan su id** entre despliegues (la clave dura 14 días en
  `.next/cache` y Vercel la conserva), así que no basta con esperar el 409
  de la acción que ya no existe (404 con Next 16.3): la
  pregunta por los avisos (`contarAvisosYDespliegue`, al volver tras 30 s y cada
  minuto) trae de qué despliegue es el servidor (`compilacionDelServidor`) y
  `RefrescoAlVolver` la compara con la de la pantalla. La pestaña queda en uno de
  tres estados (`useVersionDeLaPestana`): `al-dia`; `nueva`, otro despliegue con
  las acciones vivas, que dice arriba «El sistema se actualizó… Lo que envíes
  todavía entra, pero al enviarlo la pantalla se vuelve a cargar y se pierde lo
  que tengas a medio escribir en otra parte de ella. Envía una cosa a la vez…»
  (no «Termina lo que estás haciendo»: terminar una cosa se llevaba la otra); y `vieja`,
  la acción ya no existe (el primer `UnrecognizedActionError` pasa por
  `esDeLaVersionAnterior`, el único camino: nunca la función de Next directo),
  «…lo que envíes desde aquí no va a entrar…». En los dos deja de repintar.
  Sin respuesta a la pregunta, tampoco: sin red Next pedía la pantalla entera
  al navegador y salía la página sin conexión. El aviso de arriba se monta solo
  entonces, vacío y con el texto en la pintada siguiente (uno fijo en toda
  pantalla quedaba delante de la región de estado de cada una); si lo descubrió
  un envío que ya lo dice junto a su botón, sin región: se oía dos veces. Una
  `Ventana` abierta o que se abre en la pestaña vieja lo dice arriba de su
  contenido (`data-ventana-vieja`), en una región si llega con ella abierta y
  en su `aria-describedby` si ya se sabía al abrirla; con una ventana abierta,
  el aviso de arriba sale sin región, para que se oiga una vez. Si el aviso
  queda fuera de la vista, una franja fija bajo la cabecera lo dice corto, con
  el mismo botón (`data-franja-pestana-vieja`; su `top` se mide de
  `[data-barra-superior]`): en el teléfono, abajo de un formulario largo, nadie
  lo veía (D12 de la trigesimosegunda). «Volver a cargar» espera a que vuelva
  lo que está en camino (`mientrasSeEnvia`) y quita antes lo que la pantalla
  subió y nadie va a nombrar (`alVolverACargar`, hasta 4 s): sin esperar,
  borraba la foto del reporte que el servidor estaba guardando. Cada envío dice
  cuándo entró (`entro()`); si alguno volvió rechazado, sin respuesta o con un
  error, no recarga encima de su aviso (se llevaba «Pon al menos a una
  persona…» a los 90 ms): dice arriba que se lea el aviso junto a su botón, y
  el botón pasa a «Volver a cargar igual», que ya no espera lo que estaba en
  camino ni lo que no entró, pero sí lo que se envíe después (`cuentaDeEnvios`,
  con sus pruebas en `envios-en-camino.test.mjs`): tras un «no entró», el
  reenvío corregido recargaba a los 160 ms y dejaba su PDF suelto (F3 de la
  trigesimocuarta). Un envío nuevo devuelve el aviso a «Volver a cargar»
  (`alEmpezarUnEnvio`), fuera de la transición que envía: dentro, React lo
  pintaba cuando el envío ya había vuelto. A los 10 s
  sin respuesta, lo mismo, diciendo que si entra la pantalla se recarga sola. Si
  lo que entró lleva a otra pantalla, no recarga encima: la cortaba y dejaba la
  de antes, vacía, con el reporte ya dentro (D13 e Importante 2). Si a los 15 s
  esa pantalla no abrió, lo dice («Lo que enviaste ya entró… ya está guardado,
  no lo envíes de nuevo») y el toque siguiente va a ella (`anotarQueSeVa(destino)`,
  o adonde redirigió la acción), no a la de antes, que ofrecía enviarlo otra
  vez (F2 de la trigesimotercera). Toda cadena escrita a mano que envía por su
  cuenta, fuera de `useAccion` (subir y anotar, una planilla fila por fila, un
  conteo por tandas, el PDF de la orden que sube al elegirlo), va dentro de
  `mientrasSeEnvia(async (entro) => …)` y llama a `entro()` solo si todo entró:
  si no, «Volver a cargar» recargaba en el acto con la cotización, el Excel del
  cronograma o el PDF de la orden subidos y sin anotar (D17; C, H5 y R1 de la
  trigesimocuarta). Si esa cadena envía desde una ventana, lleva
  `useEnvioDeLaVentana`, lo de `useFotosDelEnvio` sin fotos: cerrada en vuelo,
  el botón que la abre gira y `EstadoDelEnvio` dice a su lado que sigue y, si no
  entró, por qué («La cotización que se estaba enviando no se registró: …»). Su
  rechazo se quedaba dentro de la ventana cerrada, y arriba se mandaba a leer
  «el aviso junto a su botón», que no estaba (A, H7 y R2). Ese motivo no se
  borra al reabrir la ventana; lo cambia la vuelta del envío siguiente, no su
  salida, que va en la transición y se pintaba tarde, junto al verde nuevo.
  Lo de cada ventana va por su `clave` (`useEnvioDeLaVentana(clave)`, con
  `useEstadoCompartido(…, { guardar: true })`) y sobrevive a que su botón se
  desmonte: «Nueva tarea», una búsqueda, las pastillas de estado o una pestaña
  de la orden se llevaban el botón con el desenlace, y lo que contestaba no se
  decía en ningún lado (diseño H1 y X2 de la trigesimoquinta). «Cancelar» y la
  ✕ cierran por el mismo `cerrar()` del hook: «Cancelar» en vuelo dejaba el
  botón sin girar y el rechazo sin decir (realización H1); por eso el pie de
  la ventana va fuera del `fieldset` trabado (D2 de la trigesimosexta). Si lo
  que entró se dice en la página y no en la ventana, `alEntrar` lo dice en
  verde junto al botón («La corrección que se estaba enviando quedó
  guardada…»): la corrección cerrada en vuelo que sí entraba no lo decía en
  ningún lado. El cronograma y «Subir cotización» también: su éxito no se
  guarda, y con la ventana cerrada en vuelo y la persona fuera, al volver solo
  quedaba el desenlace, que callaba lo que entró (F3 de la trigesimoctava);
  `alEntrar` lo dice en pasado («El cronograma que se estaba enviando se
  cargó.») y se calla cuando la tarjeta ya lo dice. Si ese verde afirma cómo está algo que otro puede cambiar
  («Gerencia revisa esta versión»), lleva `mientras` y el hook `ahora`: se
  calla en cuanto la pantalla dice otra cosa (la cotización ya rechazada
  seguía con el verde; D1 de la trigesimosexta). Donde el botón está en el
  encabezado de la página (subir cotización, registrar avance, reportar un
  trabajo), su estado va en la fila `estado` de `EncabezadoPagina`, debajo, no
  al lado: el texto que aparecía junto al botón lo corría de sitio con el dedo
  encima (H3). Lo mismo en la cabecera de una tarjeta: el estado del
  cronograma va en su renglón arriba del cuerpo (`EstadoDelCronograma`), que
  además sigue a la vista con «Nueva tarea» abierta (D3 y D4). Y en un
  selector del encabezado, el mando que ese día no va guarda su sitio sin
  verse (`Reservado`, en la caja diaria): «Día siguiente» y «Hoy» aparecían
  al salir de hoy y corrían la flecha bajo el puntero (D3 de la cuadragésima
  séptima). Solo donde corre algo: en un teléfono angosto «Hoy» baja a un
  segundo renglón detrás de la flecha, y su sitio guardado era un renglón
  vacío (D1 de la cuadragésima octava); con zoom o letra grande, por debajo
  de unos 330 px, también el de «Día siguiente» (D1' de la cuadragésima
  novena). Debajo de 400 px no se guarda ninguno de los dos: ahí el selector
  va solo en su renglón y la flecha no se mueve. Si el rechazo
  de una ventana cerrada en vuelo no se dice en ningún otro lado, va al aviso
  de arriba («Lo que enviaste no entró, o no se sabe si entró: …»), en vez de
  mandar a leer un aviso que no está: `noEntro(motivo)` en `useAccion`
  (funcionalidad H1), y en las cadenas a mano `empezar(decirArriba)`, con el
  `noEntro` de `mientrasSeEnvia` (D4). La ida a la tarjeta de la OT recién
  cargada sale en el acto o no sale, y nunca recarga: va con `router.push` y
  el resaltado (`target:`) se pone cambiando lo de después de «#»
  (`irALaTarjeta`). Si no puede ir sin llevarse otra cosa (otro envío en
  camino, o la persona cambió la dirección dentro de Cotización con «Atrás»,
  una pastilla o una búsqueda), el encabezado lo dice con «Ver su tarjeta»
  (Y1, F1 y D6; F1 y W2 de la trigesimoctava: tras «Atrás» la ida se llevaba
  la lista pedida). Si se fue a otra pantalla, la línea se va con Cotización,
  porque no se guarda, y lo que entró lo dice la tarjeta misma, que ya no
  ofrece cargar la OT (D5). Tampoco sale si la
  persona tocó algo después de cerrar la ventana: lo que pidió después manda
  (funcionalidad H2 de la trigesimoséptima). «Ver su tarjeta» está apagado,
  con su motivo dicho, mientras haya algo en camino: React junta su ida con
  la transición del otro envío y salía «#A#B», sin resaltar ninguna (Z2). El
  motivo va en su propio renglón debajo (`basis-full`): al lado, el botón se
  corría al encenderse, con el dedo encima (D2 de la trigesimoctava).
- **Toda ida que la aplicación hace sola tras un envío** pasa por
  `navegarSiEsDeLaPestana(router, url, desde, siNoVa)`, con la `desde` que
  `useAccion` y `useEnvio` le dan a `alTerminar` (o `partida()` tomada antes de
  una cadena a mano): sale solo si nada de lo que la persona hizo mientras se
  enviaba dice otra cosa (`laIdaSigueEnPie`). No sale si cambió la dirección
  («Atrás», un filtro, una búsqueda), si hizo clic en un enlace a otra
  pantalla en esta pestaña (el menú, una pastilla; también con Enter o un
  lector de pantalla) o abrió un aviso de la campana, que es un botón y
  pide su pantalla con `anotarQuePidioIr` (X2 de la crítica de la
  cuadragésima: la persona terminaba en el aviso sin saber que lo suyo
  había entrado), si hay otra ventana abierta, o si la ventana del envío se
  cerró y después tocó algo. Pedir otra pantalla es ese clic, no el dedo que
  apoya un enlace para desplazar ni el clic derecho ni abrir en otra pestaña:
  con `pointerdown` cualquiera de esos dejaba la ida sin salir (H2 de
  funcionalidad y X1b de la crítica de la trigesimonovena). Antes salía igual:
  cerrar «Nuevo subcontrato» en vuelo y abrir otro se llevaba lo escrito en
  el segundo, y el menú pedido terminaba en el subcontrato (W1 de la
  trigesimoctava). Cuando no sale, `IdaQueNoSalio`, una línea arriba de la
  página, dice lo que pasó con su enlace («El subcontrato quedó registrado.
  Ver el subcontrato»); se va al seguir el enlace, al llegar a esa pantalla
  por otro camino (sin contar lo que la ida le pone para esa vez, como
  «?creada=1», ni la pestaña elegida: la orden abierta desde la lista también
  es llegar; y lo que la pantalla toma sin que la dirección lo diga cuenta
  igual, `porOmision`: /personal es Activos), al quitarla, o con la ida
  siguiente a otro documento: la que sale se la lleva, también la de la OT a
  su tarjeta (R2 de realización de la cuadragésima), y la que no sale pone la
  suya. La OT que no va a su tarjeta porque la persona pidió otra pantalla no
  la toca: su encabezado se va con Cotización, y la línea se iba sin nada en
  su lugar (H1 de funcionalidad de la cuadragésima primera). La de un aviso
  no la toca: lo que dice sigue siendo cierto, y si el
  aviso se abrió mientras el formulario entraba, es lo único que lo dice. Una
  recarga la olvida. Dice también, en rojo, el rechazo de un formulario que
  no va en una ventana y volvió cuando la persona ya había pedido otra
  pantalla (`decirElRechazoSiSeFue`, con `siSeVa` en `useEnvio`): Next deja
  esa ida en cola, y el rechazo se pintaba en el formulario unos milisegundos
  antes de irse con él; nada decía que no había entrado (Y1 de la crítica de
  la cuadragésima primera). Vale para todos, no solo los de página entera: el
  que no nombra lo suyo dice «Lo que enviaste no se guardó… Volver adonde lo
  enviaste» (`SI_SE_VA_DE_LA_PANTALLA`; el tipo de cambio callaba, Z1 de la
  crítica de la cuadragésima segunda), y el que lleva dinero o un documento
  lo nombra. Lo que pudo entrar (sin respuesta, o el servidor caído a medio
  envío: un 502 de la pasarela) no se dice «no se guardó» sino «No se sabe
  si … se guardó»: decía lo contrario de lo que pasó, y su enlace llevaba a
  registrarlo dos veces (H1 de funcionalidad de la cuadragésima segunda). Lo
  enviado **desde una ventana** se dice igual, y se nombra con el título de la
  ventana («Lo que enviaste en «Pagar la orden OPT-0012» no se guardó…»): con
  «Atrás» la ventana se va con su rechazo adentro, y «Armar la etapa» o el
  subcontrato sin respuesta no lo decían en ningún lado (auditoría del PR
  439). La ventana que se pinta **una vez por fila con el mismo título**
  («Anular el pago») lleva `...deLaFila(id, 'la anulación del pago del … por
  …')` en sus opciones: con el título solo no se sabía cuál de los diez, y
  anular la fila B se llevaba la línea de la A, que seguía vigente. Igual si la
  ventana es una sola para toda la lista (la tardanza, el accesorio por quitar),
  con el de la fila elegida. Lo que va
  entre «» sale cortado a cien letras: la función de un área, de hasta 500,
  dejaba «no se guardó» en el noveno renglón del teléfono. Y el motivo de la
  base se lee ahora lejos de su ventana: el que daba un consejo a otra persona
  («Si el pago salió mal, anúlalo…») se cambia antes de decirlo
  (`siYaLaPagoOtro`). Un aviso que nace arriba con la página bajada sube lo
  justo para verse (`useSubirLoJusto`). Lo que se
  guarda para decirlo en su pantalla (`useFotosDelEnvio` con clave,
  `useEnvioDeLaVentana`, `alVolver`) también va arriba mientras la persona esté
  en otra, y la línea se va cuando la pantalla que se ve lo está diciendo de
  verdad (`seDiceAlla`, la clave; `useDecirEnLaPantalla` lo anota), no por
  estar en su dirección: con la OT que otra persona cargó mientras tanto el
  botón ya no está, y en el Resumen de la orden no está el renglón del
  cronograma. `useEnvioDeLaVentana` pide por eso `que`, cómo se llama arriba, y
  `ancla`, su tarjeta. Ahí lo dice su botón o, si la fila perdió el botón —la
  orden de tributos que otra persona anuló, pagó o volvió a emitir mientras
  iba— o no está en la pestaña que se ve, el encabezado (`EnviosSinBoton`),
  hasta que se quita. Lo guardado no pide «Recarga la pantalla»: recargarla se
  lleva el aviso, que era el único rastro (`sinPedirRecargar`). Lo que se
  registra por partes (el conteo inicial, la planilla del kardex) dice arriba
  cuánto entró y cuánto no (`loQueQuedoDelArchivo`), del archivo entero y no de
  la última vuelta. Lo que se lee sin el
  formulario delante no pide «copia lo escrito» (`sinNadaQueCopiar`). Y
  lo que ya había quedado la primera vez se dice igual arriba, con el enlace
  a lo que quedó (`siSeVa.yaEntro`, H3), en azul de información y no en el
  verde de lo que entró (H2 de diseño de la cuadragésima tercera). Sin adónde
  verlo (el gasto de área, sin `yaEntro`), su enlace vuelve al formulario y
  se porta como el rechazo: se queda con el formulario vuelto a montar (Atrás
  y Adelante) o con la ida al menú todavía en cola, sin enlace ahí, y se va
  con el envío siguiente del formulario. Se iba al nacer, como lo que llega a
  su pantalla, y nada decía que lo cambiado no se guardó (H1 de funcionalidad
  de la quincuagésima). Lo que
  quedó a medias —el comprobante en borrador, el plano que llegó a un área y
  a otra no— no lleva «no se guardó» delante: el envío dice qué decir
  (`arriba` en su resultado) y la línea lo dice tal cual, en ámbar (R7 y N2
  de esa pasada; el plano decía «vuelve a enviar sin cambiar el archivo» y,
  de vuelta con el formulario vacío, la persona lo mandaba repetido al área
  a la que ya había llegado). Su enlace vuelve al formulario, y
  ahí sigue el motivo, sin enlace, hasta que ese mismo formulario se envía
  otra vez o se quita: el envío de una ventana de la misma pantalla (la
  unidad nueva en la orden nueva) no se lo lleva (H2). «Ese mismo» es el
  formulario, no su texto (`DeFormulario`: la vez que está montado y sus
  campos): dos sin nombre de una pantalla se quitaban el motivo uno al otro
  (R8 de la cuadragésima tercera). Vuelto a montar se lo reconoce en su ruta,
  aunque la pestaña de su lista sea otra, por los nombres de sus campos,
  marcados o no, y el que tiene nombre («el comprobante») también por él,
  porque sus campos cambian con lo que se elige: reenviado con otra casilla
  o sin la OC que había marcado, entraba y arriba seguía «no se guardó» (R10
  y F3 de la cuadragésima cuarta). El que la pantalla pinta una vez por
  fila, tarjeta o documento fuera de una ventana (la versión de cada plano,
  la revisión de cada gasto, cada fila de compras, cada casilla de la ficha
  del taller, cada feriado) dice de cuál es (`documento` en `useEnvio` y
  `useAccion`): el envío del plano B se llevaba la línea del plano A (F2), y
  el de otra fila cualquiera la de esta. Dos formularios distintos de una
  pantalla con los mismos campos (repartir el peso y dar por entregados en la
  OT, las dos revisiones de una versión) dicen cuál son con lo mismo. Uno
  compartido por todas las filas no puede: cada fila lleva el suyo. Y lo que se resuelve en otro lado
  se la lleva (`yaSeResolvio`): el comprobante en borrador completado en su
  fila (F1), el PDF de la orden que su campo vuelve a decir al volver (F5).
  Lo que quedó a medias no se va con cualquier envío del mismo formulario:
  solo con el del formulario que es de ese documento (el plano, con su
  `documento`), cuando vuelve y entró, que lo completa, o dejó otra cosa a
  medias (`arriba` en el resultado), que es lo que vale ahora. No al salir: el
  que frena la validación («Marca al menos un área») o el que vuelve a fallar
  con la persona ahí se lo llevaban cuando seguía siendo cierto (R18 de la
  cuadragésima séptima). Y sin lo segundo, el reenvío que llegaba a Maestranza
  pero no a Producción dejaba arriba «Falta Maestranza», y seguirla le mandaba
  otra revisión (R21 de la cuadragésima octava). Lo de ahora lo dice el
  formulario, o arriba si ya no está: la persona se fue, o el formulario se
  desmontó en la misma dirección (plegó «PDF y revisiones», Atrás y Adelante),
  y sin eso la línea se iba sin que nada la reemplazara (W1 de la crítica de
  la cuadragésima novena: `seFueDelFormulario`). Lo que vuelve a fallar
  entero, sin duda de que no entró, tampoco la cambia arriba: «La versión del
  plano no se guardó… Vuelve a enviarla» borraba «llegó a Acabados» y «solo a
  Maestranza», y con las dos marcadas Acabados la recibía otra vez
  (`aMediasAlSalir`).
  El que registra uno nuevo cada vez no lo toca: otro comprobante se llevaba el aviso del que seguía en borrador (Y1
  de la crítica de la cuadragésima quinta), y sin ninguna salida el plano
  que ya había llegado a Maestranza seguía pidiendo enviárselo (F1 de la
  cuadragésima sexta). Cuando el documento lo elige la búsqueda (?codigo=,
  ?semana=, ?fecha= de la caja), lo dice la pantalla para todos sus
  formularios con `DelDocumento` (ver Trampas).
  Si la dirección cambió y el formulario
  sigue a la vista (una pestaña de la lista que lo pinta encima, como
  Facturas y Por pagar en Adquisiciones), lo dice él y arriba no se repite;
  y al reenviarlo, la línea se va aunque la dirección sea otra: el
  comprobante corregido entraba y arriba seguía «no se guardó» (W1 de su
  crítica). Si sigue montado se mira después de que React desmonta la
  pantalla que se va, no al pintar la nueva: al pintar, el formulario que se
  iba todavía contaba, y el rechazo que llegaba antes que la pantalla pedida
  (el plano con su subida, la tarea del informe al Dashboard) se borraba sin
  decirse. «La dirección cambió» es la del formulario, no la del enlace: lo
  que ya había quedado lleva al reporte, y con la ida todavía en cola se
  borraba en el mismo formulario que la puso. Si al aparecer queda debajo de la barra de arriba —la página
  venía bajada unos píxeles y el navegador la baja lo que mide la línea—,
  sube lo justo para verse, una vez (A y R6). La línea vieja seguía hablando de A después de que B sí
  saliera (H1 de diseño y H3 de funcionalidad de la trigesimonovena). No flota: va
  arriba de la página, y quien bajó no la ve hasta subir (H3 de diseño de la
  trigesimonovena, queda como Menor). Flotarla taparía lo que la persona está
  haciendo, y nada flota sin que lo pidan; en los formularios de página entera
  lo dice además `YaQuedo`, junto al botón que se tocó.
- **Un formulario de página entera** (orden, orden abierta desde Avance,
  trabajo, cliente, evaluación, reporte diario) se traba al entrar y lo dice
  junto a su botón con `YaQuedo` («La orden quedó registrada. Ver la orden»),
  salga la ida o no. Sin eso, con otra ventana abierta al volver («Más» en el
  teléfono), la ida no salía, la persona volvía al formulario lleno con el
  botón vivo y un segundo toque registraba otro trabajo igual (X1 de la
  crítica de la trigesimonovena). Con `juntoAlBoton: true` la línea de arriba
  calla mientras la persona siga en ese formulario: lo mismo dos veces no;
  si se va a otra pantalla, la línea sí lo dice allí. Ese mismo, no otro
  vuelto a montar en su dirección (Atrás y Adelante con «Más» abierta): ese
  está vacío y sin trabar, y la línea es lo único que dice que entró; callada,
  escrito otra vez quedaba doble (`Partida.de`, T1 de la crítica de la
  quincuagésima). El formulario que arma su partida a mano (la orden nueva) le
  pone su `de`, como `useAccion`: sin él calla igual, y la orden escrita otra
  vez volvía con «Ya hay una orden de trabajo…: revisa el número del papel»,
  que culpa al papel en vez de decir que ya entró. Un `redirect()` de
  servidor tras guardar no mira nada de eso: el cliente nuevo devuelve su id y
  el formulario va con `navegarSiEsDeLaPestana`.
  Cambiar lo de después de «#» deja la entrada del historial sin el estado de
  Next, y «Atrás» cambiaba la dirección sin cambiar la pantalla: se guarda
  `history.state` antes y se repone después (H1 de los tres auditores). El
  encabezado dice lo que pasó, «Se cargó el código y la OT de la cotización
  N.», no cómo está ahora: «ya tiene su OT» seguía después de que Gerencia la
  anulara (H3). El
  aviso de arriba es una región no atómica (`aria-atomic="false"`): al cambiar
  por qué no recargó, el lector releía sus 53 palabras antes de la frase nueva
  (E de la trigesimocuarta). Ya
  sabida vieja, nada sube a Storage: los ayudantes del navegador
  (`subirArchivoPrivado`, adjuntos, subcontratos, planilla, finanzas), la orden
  nueva, la cotización, el plano por área, la salida de la planilla y las fotos
  miran `laPestanaEsDeLaVersionAnterior()` antes de tocarlo. La foto que se
  elige dice «No se subió: el sistema se actualizó. Vuelve a cargar la pantalla y
  elígela otra vez.», sin «Reintentar», y las ya subidas se quitan en el acto
  (`quitarAlSaberseVieja`): quedan en la lista con su miniatura del disco y
  «Se quitó» encima, sin «Reintentar», con una sola alerta para todas, y debajo
  «Vuelve a cargar la pantalla para subir el reporte.» en vez de «Quita o
  vuelve a subir». El reporte diario, que no pasa por `conFotos`, al enviar
  quita sus fotos y pide elegirlas otra vez (`SE_ACTUALIZO_CON_FOTOS`); las de
  un envío en camino o en duda no se quitan nunca (`esDeUnEnvio`), y si el
  último quedó en duda dice «No se sabe si entró el reporte que enviaste:
  búscalo en Reportes diarios…» en vez de pedirlas otra vez. Una tanda cortada (el conteo inicial, la planilla)
  dice la causa una vez, en el resumen que recibe el cursor; cada fila, «No
  salió: el sistema se actualizó.» sin alerta propia (eran N alertas iguales a
  la vez), y en vez de «Registrar», que fallaría igual, «Volver a cargar la
  pantalla». Una cadena por áreas (el plano) se corta en la primera y no pide a
  la vez recargar y «vuelve a enviar sin cambiar el archivo». Un `catch` con su
  propio «Vuelve a intentar» pasa por `motivoDelFallo`: reintentar desde esa
  pestaña no entra nunca (la cotización con cliente nuevo). En `nueva`, un envío
  que revalida entra y después Next recarga el documento: lo guardado está, y
  se pierden el verde y lo que hubiera a medio escribir en otra parte de la
  pantalla; solo Skew Protection de Vercel lo evita. Por eso lo que se envía
  por partes no revalida en `nueva`: la planilla del kardex y el conteo inicial
  mandan `compilacion` y, si el servidor es de otro despliegue, ponen al día el
  kardex al cerrar su ventana (cortaban la planilla en la primera fila); en la
  pestaña al día revalidan cada fila, porque sin eso «Atrás» al stock con la
  ventana abierta traía el saldo de antes (trigesimosegunda). La campana y la
  lista de avisos, en `nueva`, pintan lo leído desde el navegador (`useAvisos`,
  la acción le dice `otroDespliegue`), y la pastilla «Sin leer» de /avisos
  también (`useSinLeer`). Una acción que no revalida también recargaba si el
  proxy refrescaba la sesión durante ella: Next cuenta esas cookies como de la
  acción y la responde revalidada (X8). Por eso, antes de cada acción, la sesión
  que vence en menos de 10 min se refresca en `/auth/sesion`, un GET que no
  repinta nada (`refrescarLaSesionAntesDeCadaAccion`, que monta
  `RefrescoAlVolver`, ver la skill `seguridad`).
- **Una cadena cortada por la traba dice qué falta.** Si el paso cortado sigue a
  uno que ya quedó (el comprobante tras la OC, el contrato tras la OS o el
  subcontrato, el Excel tras el cronograma), la ventana se cierra con lo que
  quedó y dice qué falta y dónde hacerlo: «…no se adjuntó: en otra pestaña
  entró otra cuenta. Adjúntala desde la lista.» (`pasoTrasLoQueQuedo`):
  callado, la ventana seguiría abierta como si nada hubiera entrado. En lo que sale fila
  por fila (planilla y conteo del kardex, planos por área) lo que no salió se
  queda con su motivo y su botón para enviarlo cuando vuelva la cuenta, y el
  resumen de lo que queda recibe el cursor (`AvisoEnfocado` con `key` por
  intento; en el conteo faltaba hasta la vigesimosexta, y tras «Registrar 1
  material» el cursor caía a la página). Si no quedó nada, la ventana lo dice
  con `NO_SE_GUARDO_OTRA_CUENTA` («No se guardó: en otra pestaña entró otra
  cuenta. Cuando vuelva la tuya, vuelve a enviarlo.»): callada, al volver la
  cuenta nadie sabía si lo enviado había salido (vigesimoquinta). `useAccion`
  lo dice solo cuando la cadena lanza `OtraCuentaEnLaPestana` a medias: el pago
  de Tesorería cortado mientras subía el voucher quedaba con la ventana llena y
  muda (vigesimosexta).
- **La pantalla que se abre tras un envío dice qué pasó.** Su franja
  (`?creada=1` en la orden nueva) es un `AvisoEnfocado`: un `<p>` sin rol no se
  anunciaba y el cursor quedaba en la página (vigesimosexta).
- **El anuncio al volver la cuenta lee lo que se ve** (`innerText`, no
  `textContent`): con `textContent` sumaba «tocahaz clic» de los dos textos por
  puntero de `ElegirArchivo`. El pie de un campo que solo dice su estado
  («1 KB · toca para cambiarlo») lleva `data-no-anunciar`: el cursor ya lo
  tiene delante (vigesimosexta).
- **Lo que se lee de un archivo no pisa lo que la persona escribió.** La
  lectura tarda (un escaneo, segundos): quien escribe el número mientras tanto
  lo perdía al terminar. Se guarda qué campos tocó (un `useRef` con un `Set`,
  vaciado al abrir) y la lectura llena solo los demás; si lo escrito no calza
  con lo leído, se avisa bajo el campo en una línea ámbar con `role="status"`
  («El PDF dice la OT …», «El documento dice US$ 1,180.00: revisa el total»),
  no en su ayuda gris, que se lee como un dato más. «Detectado en el
  documento» se dice solo mientras es lo que se leyó (`ayudaDelMonto`). Lo que el
  documento no trae no pisa lo que sí trae lo escrito: «390-2025» no pasa a
  «390» porque el PDF no dice el año. Al quitar el archivo se va lo que puso
  él, no lo escrito.
- **Prohibido cerrar o resetear con `useEffect` sobre el resultado** — la
  regla `react-hooks/set-state-in-effect` lo rechaza y ya nos pasó tres
  veces. Se cierra en el `alTerminar` de `useEnvio`, o se muestra «Cerrar» en
  lugar de «Cancelar» tras el éxito.
  Un formulario que **corrige lo que su pantalla muestra** (la fila, la
  tarjeta, la cifra) va con `corrige: true` en `useEnvio`/`useAccion`: el
  `alTerminar` corre en la transición del envío y se pinta junto con la página
  puesta al día, sin otro `startTransition`. Cerrado al contestar la acción, la
  pantalla seguía un segundo con lo de antes, y el formulario vuelto a abrir en
  ese segundo traía lo de antes: guardarlo, aunque fuera por otro campo,
  deshacía la corrección (D1 de diseño, quincuagésima primera pasada, en el
  plano; F1 de la crítica, quincuagésima segunda, en la actividad, el material
  y el subcontrato). Con `corrige`, la ventana de encima queda trabada desde que
  sale el envío: sin X, Escape ni fondo, y el «Cancelar» de `PieDeVentana`,
  apagado. Si lo rechazan se suelta; si entra, sigue trabada hasta la página
  nueva y la ventana dice «Guardado. Poniendo la pantalla al día…», porque React
  espera ahí a cualquier otro envío de la pestaña y el botón que gira parecía
  colgado. Lo pinta `Ventana` misma, debajo de su contenido
  (`MientrasSePoneAlDia`), y no cada pie: de las veintitrés ventanas que
  corrigen, dieciocho tienen pie propio y no decían nada (D2 de diseño,
  quincuagésima tercera pasada). Ni el pie, ni `ConfirmarAccion`, ni el
  cronograma pintan una línea suya. La región nace vacía con la traba y se va
  con ella, no en toda ventana: una fija era la que encontraba quien busca el
  aviso de la ventana por `role="status"` (la vista previa del cierre de caja).
  Si a los 8 s la página sigue sin ponerse al día, lo dice: con otro envío de
  la pestaña en camino, que espera a ese; sin otro, que lo guardado no se
  pierde, con «Volver a cargar» (D3 y D4). La ventana sigue sin cerrarse:
  cerrada, la pantalla de detrás seguiría con lo de antes. La línea llevada a
  la vista va con `scroll-mb-4`: sin margen quedaba pegada al borde (D7).
  Si el envío mismo no contesta, a los 15 s dice «Todavía no llega la respuesta
  del servidor…» con «Volver a cargar», que no lo espera
  (`volverACargarSinEsperarLoQueVa`): con la petición colgada, la ventana
  trabada no tenía otra salida que Atrás o F5 (F2 de la crítica, quincuagésima
  cuarta pasada). Como el de los 8 s, pide copiar lo escrito: recargar se lo
  lleva (H2 de diseño, quincuagésima quinta). Antes de eso, nada: el botón que
  gira basta. El envío y lo que sigue a su respuesta montan la línea de nuevo,
  con su `key`, y cuentan su tiempo desde cero; la pregunta y la espera son la
  misma línea, y se dicen solo si pasan de 400 ms (`SE_DICE_DESDE`): vuelta a
  montar entre una y otra, o dichas aunque duraran 50 ms, el pie saltaba cinco
  veces (H3 de diseño). «Guardado» se dice enseguida.
  Tras «No llegó la respuesta» o un 502 de una corrección que pudo entrar, la
  página se pone al día ya, con la ventana abierta y trabada («Poniendo la
  pantalla al día…», la traba `mirando`), y no al cerrarla: cancelada y vuelta a
  abrir antes, traía lo de antes y guardarla deshacía lo que sí entró (H1 de
  funcionalidad). Solo si no se sabe ya que la página se recargaría entera
  (`sePuedePonerAlDia`, que pregunta a `/auth/sesion?comprobar`, 3 s a lo
  más): sin servidor, Next recarga el
  documento entero; sin sesión, el refresco va a /ingresar (F1 de la crítica);
  en una pestaña de otro despliegue —ya sabido o porque el servidor contesta
  con otra `x-compilacion`—, recarga el documento entero (R34 de realización).
  En los tres se llevaba el aviso y lo escrito; ahí se pone al día al cerrar,
  como antes, y la acción que el servidor ya no conoce, ni al cerrar. Mientras
  pregunta, la ventana dice «Comprobando si el servidor contesta…» (la traba
  `preguntando`): el aviso rojo con el botón girando parecía colgado (H4).
  Que `/auth/sesion` conteste no dice que la página llegue: con el 502 de la
  acción y otro de la página, Next recarga igual y se lleva la ventana. La
  pestaña anota la traba `mirando` (`anotarLaPuestaAlDia`) y la pantalla que
  nace de esa recarga lo dice arriba, en ámbar: qué ventana se cerró, que no se
  sabe si se guardó y que se mire antes de escribirlo otra vez (G1 de la
  crítica, quincuagésima quinta pasada). Lo escrito no vuelve: cada ventana
  tendría que saber llenar sus campos. Lo mismo sin ventana a la vista —el
  formulario en línea que corrige su tarjeta, o la ventana cancelada en
  vuelo—: se anota con `anotarQueSePoneAlDia` y arriba se dice qué era (`que`
  de `siSeVa`); la nota del paso se iba con lo escrito y sin aviso (D de
  funcionalidad, quincuagésima sexta pasada).
  Un «Cancelar», «No» o «Cerrar» propio, fuera de `PieDeVentana`, va apagado
  mientras se envía **solo si corrige**: el alta con `corrige` según el caso
  (`corrige: Boolean(unidad)`) se sigue cancelando en vuelo
  (`disabled={enviando && Boolean(unidad)}`; la suite entera lo encontró roto
  en la unidad, el material y el subcontratista). Lo que el alta cancelada en
  vuelo crea entra igual, pero **no elige nada** en el formulario de atrás:
  quien recibe lo creado (`onCreada`, `onCreado`) mira `elegir`
  (`suVentanaSigueAbierta(desde)`) y, si la ventana ya se cerró, lo suma a la
  lista y dice junto a su campo que quedó registrado, sin elegirlo. La orden
  nueva tomaba la unidad cancelada en lugar de la que la persona había elegido
  entretanto (F3 de la crítica, quincuagésima cuarta pasada). Lo que el alta
  deja **en duda** (sin respuesta, el 502) va por `alQuedarEnDuda` de
  `useEnvio`: corre desde el envío, una vez, aunque la ventana se haya
  cancelado, haya otra abierta o el formulario ya no esté. Como efecto sobre
  `error` no corría con otra ventana abierta —el rechazo se suelta con ella— ni
  con el formulario desmontado al cambiar de cliente (M3 de realización y C de
  funcionalidad, quincuagésima sexta pasada). Quien guarda la lista busca lo
  enviado **sin pedir la página entera**: la orden nueva vuelve a leer las
  unidades desde el navegador, y busca el cliente por su documento y la
  carrocería por su código, que no se repiten. Un `router.refresh()` sin
  conexión, o tras el 502 que dejó la duda, recargaba el documento y se
  llevaba la orden escrita (F-A); con la sesión muerta, la llevaba a
  /ingresar (N2 de la crítica). La lectura que falla no vacía la lista ni
  suelta lo elegido: lo dice junto al campo, al pie y no en la «i»
  (`ayudaEnIcono={false}`), y vuelve a pedirla sola cada pocos segundos y
  enseguida con la conexión o al volver a la pestaña (F-B; M1 de la 57.ª: con
  el wifi conectado y sin salida no llega 'online'). Si falla con 401 o 403, es
  la sesión y no la conexión, y se dice así: que entre de nuevo en otra
  pestaña y vuelva (N3). Mientras la de otro cliente está en camino dice
  «Leyendo sus unidades…», no que no tiene; si lo que falla es la relectura
  tras la duda, la lista que se ve es la de antes y lo dice así, no que no se
  pudieron leer (Menor 1 de diseño, 58.ª). Lo encontrado tras la duda, y el
  cliente o la carrocería que entran con la ventana ya cerrada, «ya está»,
  no «quedó»: el alta que encuentra el suyo devuelve el que estaba (H2 de la
  57.ª, H1 de realización de la 58.ª). `SeleccionBuscable` vacía de origen
  dice «No hay nada que elegir.» aunque se haya escrito algo: el consejo de
  escribir menos va solo cuando hay opciones (H3 de diseño, 58.ª).
  Un formulario en línea, sin
  ventana, lleva lo mismo a mano: su «Cancelar» apagado y, si otro control de
  la fila lo cierra o abre otro igual, que cierre solo el suyo
  (`setAbierto((a) => (a === id ? null : a))`) o una `key` con lo guardado. Y
  mientras se guarda, lo que abre los demás de la lista va apagado: el
  formulario avisa con `alCambiarEnvio` y la lista guarda un `guardando`, como
  las notas de verificación y las fechas de las etapas. Abrir otro desmontaba
  el que iba en camino, y su «Guardado» o su rechazo no salía en ninguna fila
  (H2 y H3 de funcionalidad). Una cadena a mano (el cronograma) usa
  `trabarLaVentana` igual, y lo que dice en su tarjeta lo deja para cuando la
  ventana se cierre (`alCerrarLaVentana`): dicho detrás de una ventana modal,
  el lector no lo oía y la tarjeta cambiaba sin que nadie la viera (D5).
  **Las altas no llevan `corrige`**: se cierran o se rehacen al contestar, como
  siempre, porque esperar a la página les quitaba el aviso, dejaba el botón
  girando sin decir nada y, con su `useIdDelEnvio` renovado tarde, la ventana
  que se abría en ese rato mandaba el id que ya había entrado (la prueba 1x del
  banco, tras la quincuagésima segunda pasada). Por lo mismo, en un `alTerminar` con `corrige` no se renueva
  un `useIdDelEnvio`. En el plano, además, el lápiz queda `ocupado` y los otros
  mandos de la tarjeta, apagados. Al cerrarse, una región `role="status"` de la
  tarjeta dice lo que contestó, y el cursor vuelve al botón que lo abrió solo si
  quedó sin lugar (en `document.body`): a quien ya escribía en otro plano
  mientras este se guardaba, el salto le cortaba lo escrito y cada espacio
  abría y cerraba el formulario (D1 de diseño, quincuagésima segunda pasada).
- **Un rechazo que deja el registro creado** (el comprobante que entró en
  borrador y su PDF no subió) vacía el formulario como al registrar, con el
  aviso donde estaba y el cursor en él, hasta que se empieza el siguiente: lo
  escrito ya está en el borrador, y volver a enviarlo choca con su propio
  número. Lleno, invitaba a «Registrar» otra vez después de completarlo en la
  lista (`adquisiciones/formulario.tsx`). Se detecta envolviendo la acción que
  recibe `useEnvio`, no con un efecto sobre el resultado.
- Marcar de a uno (un check, un V°B°) es un `<form>` mínimo por casilla con
  campos ocultos — sin modal, sin recargar el formulario entero (ver
  `ficha-taller.tsx`).
- **Donde se decide con un toque sobre una lista, lo decidido se queda en su
  sitio y lo dice ahí** (`ListaQueSeDecide` y `useLoDecidido`,
  `src/components/ui/lista-que-se-decide.tsx`). En Aprobación de compras la
  tarjeta aprobada se iba al ponerse la pantalla al día, la siguiente subía con
  su «Aprobar» debajo del dedo y un segundo toque aprobaba otra orden, sin que
  nada dijera qué había pasado (2026-12-23). La fila decidida conserva su lugar
  y su alto, y cambia sus botones por lo que quedó, con el cursor ahí si se
  quedó sin lugar. Manda el orden que ya está a la vista, no el que trae el
  servidor: la que vuelve (la aprobada a la que le subieron el precio) vuelve a
  su sitio con sus botones; puesta al final, como la traía la base, arrastraba a
  las decididas, la lista saltaba y dos toques volvían a aprobar dos órdenes. Por
  lo mismo **ninguna fila que estuvo a la vista se va**, tampoco la que nadie
  decidió: la orden de servicio que Logística anulaba desaparecía, y la de abajo
  subía. El estado que da la base (`comoQuedaron`) manda sobre lo que se dijo:
  aprobada y anulada en la misma pantalla, la tarjeta seguía diciendo «ya puede
  enviarla al proveedor». Y cada fila lleva cuál de sus pedidos es (`pedido`, la
  hora en que se pidió): que llegue otra vez no dice si volvió a esperar o si la
  lista se leyó antes de decidirla, y la que subía de precio con otra aprobación
  en camino se quedaba «Aprobada», con el monto nuevo y sin botones. Lleva también
  lo que muestra (`muestra`): si cambió y otra persona la aprobó sin que dejara de
  esperar, el `pedido` es el mismo, y la tarjeta daba por aprobado en verde un
  monto que nadie aprobó. Lo que dice solo la base no le quita el cursor al aviso
  de la que se acaba de decidir. Quien mira sin decidir (Logística) lee lo mismo
  donde irían los botones. Y lo decidido no se quita solo, ni al volver tras un
  rato en otra aplicación: se probó, y la lista saltaba igual, con otra compra
  donde estaba el dedo y una que nadie había mirado arriba, fuera de la vista. Se
  va al salir de la pantalla. La que se decidió aquí y vuelve a esperar lo dice
  sobre sus botones (`antes`): callada, parecía que el toque no había entrado. Lo
  que pide hacer algo «antes de aprobarla» va en `MientrasEspera`. Se prueba con el
  dedo, por coordenadas y con el segundo toque apenas se repinta, a 360, 390 y
  1440 px: `probar-toque-de-mas.mjs`. Desde entonces la llevan también Horas
  extras (en una tabla, `enTabla`), Insumos por autorizar y las dos bandejas del
  Kardex (`probar-toque-de-mas-otras-listas.mjs`), que tenían lo mismo. Tres cosas
  que costaron ahí: lo que queda dicho va donde estaba el botón y con su alto,
  porque el segundo toque cae en él (con un enlace en ese lugar abría otra
  pantalla, y en un hueco le quitaba el cursor al aviso); lo que se escribió se
  sigue leyendo en su sitio, sin campos, o el bloque queda con un hueco del
  tamaño del formulario; y en una tabla las columnas llevan ancho propio y el
  vacío, su `colSpan` exacto. Y cuatro que vieron sus auditores: la que vuelve a
  esperar crece un aviso y corría las de abajo entre los dos toques, así que la
  lista sujeta la fila que se tocó (`SujetaLaTocada`), una sola para toda la
  pantalla: con una por lista, la de abajo corría la página y el segundo toque
  validaba la compra que acababa de entrar en la de arriba. Sujetar una corre las
  demás: la que cambió de sitio, la que entra y la que recupera sus botones no
  toman toques por un segundo (`frenarElToque`), porque quien iba con el dedo a otra
  validaba esa. Y dentro de una fila con casillas, lo que llega con la pantalla
  abierta entra sin marcar (Insumos por autorizar); el botón que envía cambia
  su ícono por la rueda, o a 360 px empuja a los demás a otro renglón y la fila
  guarda ese alto; lo de un pedido anterior (su error, su ventana) se suelta al
  volver a esperar, con `key={pedido}` o `useAlVolverAEsperar`; y `comoQuedaron`
  trae también la que ya no tiene decisión en pie (`estado: ''`: se anuló, cambió
  la cantidad), o la fila sigue diciendo «Se pagan». Una lista nueva que se
  decide de un toque nace con esto, y su caso entra en esa sonda.
- Todo botón-icono lleva `aria-label`; los iconos decorativos, `aria-hidden`.
  Los estados marcables llevan `aria-pressed`.

## Descargas

Nunca `window.open` después de un `await`: al volver del servidor el clic ya
no cuenta como acción del usuario, el navegador bloquea la ventana en
silencio y el botón «no hace nada» (nos pasó con la descarga de documentos).
Lo que sí funciona:

- Archivo del mismo dominio → un `<a href download>` de verdad, o crear el
  enlace y hacerle `click()` (ver `lista-documentos.tsx`).
- Archivo del almacenamiento de Supabase → **otro dominio**, donde el
  atributo `download` no vale: hay que pedir el enlace firmado ya marcado
  como descarga (`createSignedUrl(ruta, 300, { download: nombre })`).
- Contenido armado en el servidor → una ruta `route.ts` que devuelve el
  archivo con `content-disposition: attachment`; una acción de servidor
  devuelve datos, no adjuntos (ver `cotizaciones/[id]/pdf/route.ts`).

## Subidas

El archivo va primero al almacenamiento y **después** una acción lo anota en su
tabla. Entre las dos cosas hay un hueco: si la acción devuelve error, el archivo
se queda donde ninguna fila lo nombra, y ahí solo lo ve quien lo subió (en
`adjuntos-ot`, por `owner_id` desde la migración `20261017402000`; antes no lo
veía nadie y hubo que sacar a mano el Excel de un cronograma).

La forma correcta es anotar con `anotarSinDejarloSuelto`
(`src/lib/subida-privada.ts`), como ya hacen `subirArchivoPrivado`,
`adjuntos.ts` y las demás: si la anotación devuelve `!ok`, quita el archivo. Si
**no llega la respuesta**, no lo quita a ciegas —la fila pudo entrar, y quitarlo
deja una orden que nombra un archivo que no existe; el banco lo mostró el
2026-10-19 con «Subir PDF»—: pregunta otra vez con la misma ruta y el mismo id.
Para eso **la acción tiene que contestar `ok` cuando es el mismo pedido otra
vez**: o por id (`if exists … then return p_id` en la función), o, ante el
duplicado, releyendo la fila por su ruta —un uuid de esa subida— y comparando
quién y para qué documento (`registrarAdjunto`, `crearOrden`, las tres de la
cotización, `registrarDocumentoCompra`). Si contesta «duplicado» o «ya quedó
registrada», la pantalla dice en rojo «mira si quedó» aunque quedó (lo vio la
auditoría del 2026-10-22). Si ni la segunda vez hay un sí, intenta quitarlo: la
política del bucket deja quitar solo el que ninguna fila nombra. Lo que queda sin
saber se dice: «mira si quedó antes de volver a subirlo». Y si la subida es
opcional —el Excel que acompaña a un cronograma ya cargado—, su fallo no puede
tragarse el aviso de lo que sí entró.

Para que el archivo pueda viajar a `ot/{orden}/…` antes de que la orden exista,
el identificador se decide en el navegador con `crypto.randomUUID()` y la base
crea las dos cosas en la misma transacción (ver `emitir_orden_de_cotizacion`).

**La acción que anota el archivo no llama a `redirect()`.** En Next 16, una
acción de servidor que termina en `redirect()` hace que la promesa que espera el
navegador se **rechace** con el error de redirección: el `catch` que limpia el
huérfano corre también cuando todo salió bien, y borra el archivo de una fila que
ya existe. Pasó con la orden sin cotización el 2026-10-19: se registraba y quedaba
sin PDF, y solo lo vio el banco consultando `storage.objects` después del clic.
La acción devuelve `{ ok: true, datos: { id } }` y el formulario navega con
`router.push` (ver `ordenes/nueva/formulario-orden.tsx`).

## PDF de documentos de la empresa

Se arman con `@react-pdf/renderer` en el servidor (`src/lib/pdf/`), con la
paleta del manual y el logo oficial leído del disco. Dos trampas ya pagadas:
el `lineHeight` puesto en el estilo de `<Page>` lo heredan los elementos
`fixed` y **el pie desaparece de la hoja sin avisar** —va en cada estilo de
texto, y nunca dentro del pie: ni en su caja ni en sus textos, que también lo
borran (pasó con la evaluación de desempeño, 2026-10-01)—; y un `fontSize` grande necesita su `lineHeight` explícito o pisa la
línea siguiente.

## Texto

**La letra más chica es de 12 px (`text-xs`)**, también en cabeceras de
tabla, códigos, notas y las pestañas de la barra de abajo (decisión de DKS,
2026-11-25): había 183 textos de 9, 10 y 11 px y en el teléfono del taller no
se leían. ESLint lo corta (`eslint.config.mjs`): ve `text-[11px]` y
`text-[0.7rem]`; no ve un `style={{ fontSize }}` ni el CSS, que no se usan
para esto. Quedan fuera, con su permiso escrito al lado, la burbuja del
contador (campana y barra de abajo), el glifo «i» de `Campo` y el formato de
salida de almacén, que se imprime y se firma. La cotización y el expediente
son pantallas de trabajo: van a 12 px.

Castellano peruano de taller, sin anglicismos de oficina: «dar de alta»,
«visto bueno», «no se pudo». Los títulos dicen qué es la cosa. Para qué sirve
va en `ayuda`, detrás del botón «i» (`TituloConAyuda`); la `descripcion`, a la
vista, es solo para lo que cambia: la fecha, el total, cuántos hay, la regla
vigente. Un aviso que pide algo dice su motivo a la vista. Los estados vacíos
siempre dicen cuál es el siguiente paso («Da de alta el primero con el botón de
arriba»).

## Skills de diseño de terceros

`impeccable` y `ui-ux-pro-max` (origen y cambios en `docs/SKILLS-DE-TERCEROS.md`)
sirven para **revisar** lo que se construye con esta skill, no para reemplazarla:

- Esta skill manda. Componentes, tema, marca (logo, letra, íconos Lucide),
  formularios y formatos no se cambian desde ellas; una sugerencia de otra letra,
  otra paleta u otros íconos va a DKS como sugerencia, no al código.
- Toda pantalla de la aplicación es modo **Operate** de `impeccable`: sirven
  `critique`, `audit`, `harden`, `clarify`, `adapt`, `layout`, `distill`,
  `quieter` y `polish`. Se marca y se consulta rápido; no se admira.
- La revisión con ojos frescos la hace `auditor-diseno` (skill `auditar`).

## Comprobación visual

Dónde se mira depende de la máquina. En las dos, con la cuenta del puesto que
usa la pantalla, nunca ADMIN.

**En la nube** (contenedor Linux con Postgres 16 y Chromium en `/opt/pw-browsers/`)
el banco local corre (`herramientas/banco/README.md`) y es donde se mira, antes
del PR. `BANCO_CORREO='<puesto>.local@metalwork.test' BANCO_CLAVE=… node
herramientas/banco/recorrer.mjs` visita cada pantalla con sesión iniciada, junta
los errores de consola y guarda captura —pantalla nueva → sumarla a `RUTAS`—;
sin `BANCO_CORREO` entra como ADMIN y no prueba nada. Los botones se prueban con
clic real contra `localhost:3111` en un `herramientas/banco/probar-*.mjs`:
interacción nueva de peso → su `probar-*.mjs`, que consulta la base después del
clic, con el arranque de `probar-caja-diaria.mjs` (`BANCO_CHROMIUM`,
`--no-sandbox`, cuentas `*.local@metalwork.test`). Los scripts de
`herramientas/recorrido/` aquí no arrancan: buscan Chrome de Windows.

**En el equipo Windows** el banco no corre (no hay Postgres ni `psql`). Las vistas
previas de cada rama en Vercel piden iniciar sesión en Vercel antes de abrir, así
que `mirar.mjs` no entra; el único despliegue que abre es **metalworkperu.app**,
que es producción y solo cambia al unir a `main`. Ahí se mira después de unir:

```bash
MSYS_NO_PATHCONV=1 URL=https://metalworkperu.app USUARIO='<cuenta del puesto>' \
CLAVE='<su clave>' CAPTURAS="<carpeta del scratchpad>" \
"/c/Program Files/nodejs/node.exe" herramientas/recorrido/mirar.mjs /carrocerias carrocerias 'h1' 'tbody tr'
```

La clave la pone quien corre el mando; nunca va al repositorio ni a la memoria,
y **nunca es la clave temporal común**: las cuentas de producción son de gente
real. Si DKS no le dio al hilo una cuenta propia para ese puesto, el mando lo
corre DKS o se dice que la pantalla no se vio. El PR dice que esta mirada queda
para después de unir; si al mirar algo falla, se arregla o se revierte en el
acto y se avisa en el hilo.

Los selectores que se le pasan **se cuentan y se listan por texto**, y eso es la
prueba: cuántas filas trajo la tabla y qué dicen. La captura PNG no vale como
comprobación —no siempre se puede abrir—, así que una pantalla no se da por vista
sin el conteo y el texto. Sin selectores, `mirar.mjs` solo dice que la página
cargó, que es casi nada. Pantalla nueva → mirarla con los selectores que la
delatan si viene vacía (`tbody tr`, el `h1`, el estado vacío). Lo mismo vale para
los scripts del banco.

**El banco aplica las políticas de Storage desde el 2026-10-20**, pero no el
tamaño máximo ni los tipos permitidos de cada cubeta (`herramientas/banco/README.md`
› Lo que respeta y lo que no). Antes firmaba y servía cualquier archivo, y una
pantalla podía mostrar un PDF que Supabase habría rechazado. Igual, toda subida o
quitada de archivo se comprueba en el `probar-*.mjs` consultando `storage.objects`
después del clic, y lo que dependa de una política de Storage se prueba también
en un check con `set local role authenticated`.

## Trampas

*(Sección viva: aquí se anota lo que salió mal al construir pantallas. Ver `aprender`.)*

- **Cambiar solo la búsqueda no vuelve a montar la pantalla.** En Next 16, ir
  de `?codigo=A` a `?codigo=B` (un enlace, el aviso de la campana, Atrás, la
  flecha del día) deja montado el segmento, y cada formulario se quedaba con
  lo escrito, lo elegido y los ids del primero: el plano de un código salía
  en el otro, y el cierre de una caja con el día de otra (X1 de la crítica de
  la cuadragésima quinta). Lo que es de ese documento va dentro de
  `DelDocumento` (`components/estructura/del-documento.tsx`): lo monta de
  nuevo con cada uno (`key`) y le dice a cada formulario de cuál es
  (`DocumentoDeLaPantalla`), para que la línea de arriba no tome el envío del
  código B por el del A. Un formulario suelto que depende de la búsqueda lleva
  su propia `key` (el gasto del mes, el pago de la oficina, el filtro del
  kardex), y lo que va fuera de `DelDocumento` también: el selector de día de
  la caja, sin control, se quedaba con el día escrito a mano o con el de la
  entrada, debajo de los saldos de otro (H3 de diseño de la cuadragésima
  sexta). La `key` va en lo que tiene que olvidar, no en lo que tiene el foco.
  El buscador de una lista con pastillas es `BuscadorSimple`, que sigue a la
  URL y se lleva lo escrito en la pastilla: el de trabajos sin orden era un
  formulario sin control y quedaba con lo escrito sin buscar, o vacío, sobre
  la lista de otro filtro (D4 de diseño de la cuadragésima séptima). Y busca
  con `filtrosDeBusqueda`, sin tildes y por palabras, como las demás: el de
  trabajos armaba su `ilike` y «pestana» no encontraba «pestaña» (F2 de
  funcionalidad de la cuadragésima octava). Si no encuentra nada, el consejo
  nombra las pestañas donde sí puede estar, no siempre la misma (D2).

- **Lo que solo explica no va a la vista, y nada flota sin que lo pidan.** El
  2026-10-19 DKS lo corrigió por segunda vez: «cuadros flotantes que no dan o
  aportan… puede ser un botón de una información para que no ocupe mucho
  espacio». Había un párrafo de «para qué sirve» bajo cada título y cada
  tarjeta, y un aviso con sombra que se quedaba flotando en Tesorería después
  de cada pago. La explicación va en `ayuda` (botón «i», se abre en su lugar) y
  el aviso de la caja, en un botón de la barra que se abre al tocarlo
  (`AvisoDeLaCaja`), salvo lo que pide atención («La caja no se movió»), que
  se abre solo: en el teléfono, una alerta arriba de la página queda miles de
  píxeles por encima de la factura que se acaba de pagar. Antes de
  escribir un párrafo bajo un título o un cuadro `fixed`, preguntarse si cambia
  con los datos: si no cambia, es `ayuda`. Ojo al partir: la cifra o la regla
  vigente se quedan en `descripcion`, o la tarjeta sale vacía para quien no
  edita (pasó con «La regla de tardanza»).

- **Una OT manual y una OT histórica comparten rutas, pero no responsables.**
  En el flujo nuevo Diseño define etapas y planos; Supervisión crea las tareas
  de su área y reporta cada avance con foto. Al reordenar la pantalla, revisar
  `TeToca`, botones, acciones de servidor y políticas de `ot_actividades` con
  los dos tipos de OT. Ocultar un botón no revoca la edición por URL o API.

- **Quien crea un plano y el área de la etapa son cosas distintas.** Diseño e
  Ingeniería crea el plano, pero lo vincula a la etapa del área que lo utilizará
  (por ejemplo Maestranza). Al mostrar etapas elegibles para un plano, filtrar
  por la OT, no por el área Diseño; de lo contrario una OT con etapa válida
  muestra «primero crea la etapa» y bloquea a la propia cuenta de Diseño.

- **Una función nueva debe tener salida para las OT existentes.** Antes de
  ocultar edición con un indicador introducido por migración, consultar cuántas
  OT activas conservan el valor histórico y si tienen trabajo vinculado. Si una
  necesita el flujo nuevo, ofrecer conversión comprobada en la pantalla; de lo
  contrario la función parece terminada, pero el usuario no puede usarla en su OT.

- **El PDF extraído no es todavía una vista previa.** Un `iframe` con una URL
  local puede quedar blanco en el navegador integrado aunque la lectura del
  archivo y el formulario funcionen. Para PDF elegido por la persona, reutilizar
  `VistaPreviaPdf` y comprobar visualmente al menos dos páginas en el despliegue.
  El PDF ya guardado se ve con `VisorDeArchivos` (arriba, en los componentes).
  Contar el elemento o verificar solo el texto extraído no prueba que se vea.

- **En la pantalla, un PDF se abre con `abrirPdf`
  (`src/components/archivos/pdf.ts`), nunca con `unpdf`.** `unpdf` lee el
  texto (cotizaciones, órdenes y facturas), pero viene sin los descifradores de
  CCITT, JBIG2 y JPEG 2000: la hoja escaneada salía en blanco y se daba por
  lista, sin error (2026-12-23; la vista previa del PDF que se sube lo tenía
  desde antes). Esos tres lectores todavía dibujan con él la hoja que mandan a
  reconocer: un escaneo así les llega en blanco. Y al leer deja el suyo en
  `globalThis.pdfjsWorker`, que `pdfjs-dist` toma sin preguntar: tras «Subir
  cotización» volvían a salir en blanco todos los escaneos de la pestaña, por
  eso `abrirPdf` arranca su propio `Worker`. Lo mismo vale para
  probarlo: una hoja «lista» no prueba nada, se cuentan sus píxeles oscuros
  (`probar-visor-de-archivos.mjs`, con los escaneos de
  `herramientas/banco/escaneos/`).

- **El menú no es el límite de acceso.** Los permisos de lectura amplios de
  Gerencia o Tesorería pueden llenar el menú de enlaces ajenos a su trabajo.
  Verificar el menú por puesto en escritorio y móvil; comprobar aparte que
  servidor y RLS rechacen una URL directa sin permiso. Ocultar el enlace no
  sustituye esa protección.

- **El menú se ordena por el área que lo usa, no por el módulo que lo construyó.**
  El 2026-10-13 DKS vio «muy desordenado» el menú de Logística, Requerimientos y
  Almacén: cada hilo había colgado su pantalla donde cayó («Abastecimiento» tenía
  compras, recojos, kardex y valorización mezclados, y «Requerimientos» mandaba
  a Logística). Y ordenar el catálogo no bastó: el 2026-10-14, entrando con
  cada cuenta, a Requerimientos le salían los cuatro almacenes de Almacén bajo
  «Almacén» y a Contabilidad «Logística › Proveedores», porque cada permiso de
  lectura colgaba la pantalla bajo el área que la lleva; y las pestañas del
  teléfono salían de un orden único (a Requerimientos le tocaban Kardex, Gastos
  y Precios, y no su lista de RQ). Desde entonces `NAVEGACION` es solo el
  catálogo y **cada puesto tiene su menú en `MENU_POR_PUESTO`**: su trabajo en
  orden (primero lo que espera por él), después «Consultas», y sus cuatro
  pestañas. Una pantalla compartida está en el catálogo una vez por área, con
  el permiso de cada una. **Al agregar una pantalla, sumarla al menú del puesto
  que la usa: no entra sola**, y mirar ese menú completo con su cuenta, en
  escritorio y en teléfono.

- **El menú del monitor tiene que entrar a 900 px de alto, y sus grupos se
  pliegan** (decisión 7 del plan de orden y diseño, 2026-11-25). Antes el de
  Administración dejaba cuatro entradas bajo el borde y, con una OT abierta,
  seis más; se mide a 760 px, lo que deja de alto un monitor de 900 con el
  navegador. Cada grupo de `MENU_POR_PUESTO` puede llevar su `pliegue`: `fijo`
  (no se pliega: «Principal»; «Por aprobar» de Gerencia, pendiente),
  `abierto` (lo que vale si falta) o `plegado`. «Consultas» nace plegado si el
  puesto no dice otra cosa (lo de todos los días no va en «Consultas»: el
  tipo de cambio de Contabilidad pasó a su grupo de trabajo el 2026-12-18,
  cuando sus «Consultas» abiertas dejaron el menú más alto que 760 px), y un puesto con un solo grupo además de «Principal» lo lleva fijo
  (plegarlo escondería todo su trabajo). Va en una cookie por puesto
  (`cookieDelMenu`) que el layout lee, para que el servidor pinte el menú ya
  plegado: con `localStorage` se pintaba abierto y saltaba al hidratar. El
  grupo de la pantalla abierta se abre solo y, plegado, el grupo suma los pendientes de sus módulos, para que lo que le
  toca no se esconda. Al recargar, la entrada activa se trae a la vista
  dentro del menú. Las filas miden 32 px en el monitor con ratón y 44 en el
  cajón «Más» y con el dedo (`pointer-coarse:`). Un ícono no se repite en el menú de un puesto: con
  treinta entradas, dos iguales hacen dudar (Gerencia tenía cuatro pares).

- **Lo que el marco cuenta no se espera, y mientras tanto dice «contando»**
  (supervisión del 2026-12-23). El layout esperaba hasta treinta cuentas antes
  de pintar algo; ahora las empieza y las pasa como promesa (`useLoQueLlega`).
  Una lectura nueva en `src/app/(app)/layout.tsx` va igual, nunca con `await`,
  salvo la sesión y las cookies. El globo que se cuenta dice «···» y su entrada
  «contando lo pendiente»: vacío se leía «nada te espera». Guarda el ancho de
  una cifra también sin nada (`SitioDelGlobo`): sin él, un nombre largo iba en
  dos renglones mientras contaba y en uno después, y el menú de abajo saltaba.
  Lo que no se pudo contar lleva «!», y qué es eso se dice una vez, en la
  cabecera del menú: dicho en cada entrada, el menú bajaba 180 px con la
  pantalla ya a la vista. Y si la señal se corta a media carga, React no avisa:
  a los 30 s `useLoQueLlega` lo da por no leído, en vez de «contar» sin fin. Lo
  mismo con una pantalla que manda sus partes en un `Suspense`: va dentro de
  `SiNoLlega`, con `<Llego />` al final de lo de adentro, o el esqueleto se
  queda para siempre (el Dashboard; en Órdenes de trabajo falta).
  No va en un `Suspense`: el menú se quitaría y se volvería a poner, con el
  cursor y lo bajado de la lista. Ni en el valor de un contexto que envuelva la
  pantalla: si cambia mientras algo de abajo todavía se carga, React tira lo que
  mandó el servidor y lo arma otra vez en el navegador; `PendientesDelMenu`
  guarda las cuentas aparte y cada lista se suscribe. Una lectura que piden a la vez el menú y la
  pantalla va con `unaVez` (`src/lib/datos/una-vez.ts`), que la hace una sola
  vez por carga. Lo mira `probar-menu-cuenta-aparte.mjs`; una prueba que lee
  globos espera antes a `nav[data-cuentas="contado"]`.

- **Una lista de «lo que puede escribir» no sirve para decidir «lo que ve».**
  El 2026-09-14 la pestaña Actividades pasó a recibir solo las áreas cuya hoja
  la persona puede *armar*, y el mismo arreglo decidía qué tablas se pintaban:
  el operario, que reporta pero no arma, se quedó sin su hoja y sin «Reportar
  día» un día entero, y la prueba —hecha solo con Diseño— salió llena. Al
  cambiar qué calcula una prop de permisos, buscar **todos** sus usos en el
  componente y separar en dos props lo que se muestra de lo que se ofrece
  para escribir; y mirar la pantalla con cada rol que la usa, no solo con el
  que motivó el cambio.

- **Una función de un archivo `'use client'` no se llama desde el servidor.**
  Exportar un ayudante puro (un resumen, un formateo) junto a un componente de
  cliente y llamarlo desde una página de servidor compila, pasa TypeScript y
  ESLint, y en la pantalla tumba la página entera: «Attempted to call X() from
  the server but X is on the client». Le pasó a `resumenMedidas` en Carrocerías
  (2026-10-01) y solo se vio al abrirla con la cuenta de Diseño. Las funciones
  puras que usan los dos lados van en `src/lib/dominio/`.

- **Toda `.grid` lleva por base una columna `minmax(0, 1fr)`** (`globals.css`).
  Sin eso, `grid sm:grid-cols-2` en el teléfono tenía una columna `auto` que
  crecía con el texto más largo: Gestión de compras medía 493 px en un teléfono
  de 390 (2026-10-19). Cualquier `grid-cols-*` le gana. Para centrar se usa
  `place-items-center`, no `place-content-center`, y una rejilla dentro de un
  `flex`, un `absolute` o una celda necesita su ancho o su `grid-cols-*`: ya no
  toma el de su contenido. Un `whitespace-nowrap` largo dentro de una rejilla
  ahora se sale de su columna en vez de ensanchar la página: va con `truncate`.

- **Una vista de tablero no sirve para la ficha de un documento cerrado.** Las
  etapas de la OT salían de `ot_tablero_etapas`, que esconde las órdenes
  entregadas, facturadas y anuladas: la OT cerrada decía «Diseño aún no definió
  las etapas» con todas hechas, y sus tareas, «Etapa: Sin nombre». La ficha lee
  la tabla (`listarEtapas`, de `ot_etapas`); la vista queda para el tablero
  (2026-12-23).

- **Una columna nueva no aparece sola.** Aunque esté en la base y en los tipos,
  la pantalla la ignora hasta que se agrega al `select` explícito de
  `src/lib/datos/*`. El síntoma es un campo vacío sin ningún error.

- **Dos documentos son dos pantallas, no una con condiciones.** La cotización de
  venta y la cotización de trabajo son documentos distintos, los hace gente
  distinta y llevan datos que la otra parte no debe ver: el vendedor no tiene
  por qué mirar el costo del acero. Se intentó dos veces meter las partidas, la
  ficha técnica y los accesorios en la pantalla de venta escondiéndolos con
  condiciones —primero por permiso, después por estado— y la empresa lo devolvió
  las dos veces: una condición tapa el bloque en el estado que se pensó y lo
  deja asomar en el siguiente. Hoy viven en `/cotizaciones/trabajo/[id]`.

  **La regla:** cuando el negocio dice que son dos cosas, se separan por ruta y
  por permiso, no con un `&&`. Si aparece la tentación de añadir una condición
  más para esconder un bloque de otra área, esa es la señal de que falta una
  pantalla. Lo que no se separa se vuelve a colar, y quien lo descubre es el
  cliente mirando por encima del hombro de alguien.

- **Las cantidades se suman y restan redondeadas a sus tres decimales.** La base
  rechaza una cantidad con más, y en el navegador 5.3 − 2.1 da
  3.1999999999999997. La salida del kardex lo proponía como cantidad y como
  `max` (2026-10-21): la base la rechazaba con «Indica material, cantidad…», que
  no era el motivo, no dejaba escribir 3.2, y con 0.1 + 0.2 separados de 0.3 la
  ficha avisaba «Se separó 0 M más de lo que hay». Lo que se puede lo cuenta la
  capa de datos (`stock-almacen.ts` da `disponible` y `de_mas`), y lo que la
  pantalla tenga que componer pasa por `redondearCantidad`
  (`src/lib/dominio/almacen.ts`). Las pruebas con unidades enteras no lo ven: el
  `probar-*.mjs` de una cantidad lleva un material en metros.

- **En una sonda, después del clic que cierra una ventana se espera lo que cambia,
  no a la red.** La ventana se cierra con el resultado de la acción, unos 230 ms
  después del clic, y la pantalla repintada llega entre 0,4 y 1 s más tarde.
  `waitForLoadState('networkidle')` no espera nada: la página ya llegó a ese
  estado al abrirse y la llamada vuelve en el acto. `probar-anular-oc` leyó así
  la fila de la OC antes de que se fuera y falló en todas sus corridas, también
  en `main`, hasta el 2026-10-23. Se espera el localizador del estado esperado
  —`waitFor({ state: 'detached' })` de la fila que se va, o la que aparece con
  `hasText`— con su `timeout`, y la comprobación va después: si a los 15 s no
  cambió, falla, que es lo correcto. Hay unos 58 `networkidle` más en las sondas
  que pueden esconder la misma carrera.
