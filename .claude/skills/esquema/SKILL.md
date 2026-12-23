---
name: esquema
description: Convenciones del esquema y el ciclo de validación de Metal Work — cómo se escribe una migración, cómo se prueba con checks, cómo se regeneran los tipos y cómo se corre el banco local. Usar antes de tocar supabase/migrations, db/test o los datos de demostración.
---

# El esquema y su ciclo de validación

Regla de oro del proyecto: **nada se declara terminado sin haberlo visto
funcionar.** El esquema se prueba contra Postgres real, la pantalla contra el
banco local, y la interacción con clic real.

## Migraciones

- Viven en `supabase/migrations/`, numeradas `202601010000NN_nombre.sql`,
  y son **idempotentes**: `create table if not exists`, `drop policy if
  exists` antes de crearla, seeds con `on conflict`. Volver a correr la
  migración deja lo mismo.
- Cada una abre con un comentario que cuenta **por qué existe** en el
  lenguaje de la empresa, no qué hace en SQL. El «por qué» sale de los
  documentos reales (`docs/ANALISIS-ONEDRIVE.md` es la fuente de verdad de
  formatos, numeración y códigos).
- Los seeds que transcriben documentos reales (fichas técnicas, pasos de
  verificación, feriados) usan funciones sembradoras que **reemplazan** la
  lista completa (`sembrar_verificacion`), para que re-ejecutar no duplique.
- Español en todo: tablas, columnas, funciones y mensajes de error. Los
  mensajes de `raise exception` los lee el usuario final — se redactan como
  para él («La OT 2921-2026 no se puede programar sin fecha…»).
- Seguridad de cada objeto nuevo: ver la skill `seguridad`. No es opcional.
- **Un índice de clave foránea solo se crea si la migración dice cuál de las
  tres cumple**: (a) no existe ya un índice cuya primera columna coincida, (b) la
  aplicación filtra de verdad por esa columna, (c) el padre se borra en algún
  flujo. Ninguna de las tres → no se crea, aunque `get_advisors` lo pida: solo
  añade coste de escritura y otro aviso de «índice sin usar». Está medido en la
  skill `datos`, «Lo que ya se midió»; saltárselo costó 28 índices y una
  migración para retirarlos.

## Checks (`db/test/checks/`)

- Un archivo por dominio, `NN_nombre.sql`, dentro de `begin; … rollback;`.
- Ayudantes del shim: `test.afirmar(cond, msj)`, `test.debe_fallar(sql,
  msj)`, `test.crear_usuario(...)`, `test.como_usuario(id)`; para probar RLS
  de verdad: `set local role authenticated` y al final `reset role`.
- psql **no interpola** `:'var'` dentro de bloques `$$`: los IDs viajan con
  `set_config('prueba.x', v, true)` / `current_setting('prueba.x')`.
- Un `insert … select` que devuelve cero filas «pasa» sin evaluar la
  política — cuidado con falsos verdes en `debe_fallar`.
- Los valores esperados se derivan del catálogo, no se escriben a mano,
  para que la prueba siga valiendo cuando la empresa ajuste sus datos.
- Probar el **fracaso primero**: antes de arreglar un error reproducirlo en
  una transacción, y dejar el check que lo habría atajado.

## El ciclo completo, en orden

```bash
./scripts/verificar.sh                        # tipos, TypeScript, ESLint y números de migración
./scripts/db-test.sh                         # esquema + todos los checks
./scripts/generar-tipos.sh                   # regenera src/types/database.ts
BANCO_CLAVE='...' ./herramientas/banco/preparar.sh   # rehace mw_demo
node herramientas/banco/servidor.mjs         # API compatible (5599)
npx next dev -p 3111                         # con las variables del banco
BANCO_CLAVE='...' node herramientas/banco/recorrer.mjs  # todas las pantallas
npx tsc --noEmit && npx eslint && npx next build
```

- Postgres local corre en el socket `/tmp` puerto `5433`; si no responde (en la
  nube, `pg_ctl` no corre como root y sin `config_file` no encuentra su
  configuración; `jit=off`, como Supabase, ver la skill `datos` › Rendimiento):
  `su postgres -c "/usr/lib/postgresql/16/bin/pg_ctl -D /var/lib/postgresql/16/main -o '-c config_file=/etc/postgresql/16/main/postgresql.conf -c jit=off -p 5433 -k /tmp' -l /var/lib/postgresql/pg-5433.log -w -t 120 start"`.
- Columna nueva en una tabla → regenerar tipos **y** agregarla al `select`
  de la consulta que la necesita (`src/lib/datos/*`): el select es explícito.
- Tabla nueva con relación → el banco (PostgREST propio en
  `herramientas/banco/`) resuelve los embeds por FK igual que Supabase; si
  hay dos FKs a la misma tabla, nombrar la constraint en el select
  (`usuarios!tabla_columna_fkey`).

## Datos de demostración (`db/demo/datos-demo.sql`)

- Idempotentes por guardas `if not exists (select 1 from …)` — elegir como
  centinela una tabla que **esta** sección llena, no una que llena otra.
- Cuentan una historia verosímil del taller (una OT en proceso a medio
  verificar, una pausada con motivo…) porque las capturas de presentación
  salen de aquí.
- Lo que tiene función se carga con ella y con la sesión del puesto que da ese
  paso (`pg_temp.demo_como`, `pg_temp.demo_puesto` en la sección de compras y
  almacén): así cada número sale de su serie y la regla se cumple. Copiar a mano
  queda para lo que no se puede llamar desde SQL (un archivo que tiene que estar
  en Storage), con un comentario que explica por qué. Desde la entrega 3 del
  plan de datos de demostración (2026-11-28) eso vale para todo el archivo: la
  OT nace de su cotización aprobada, Diseño pone las etapas y el taller avanza.
- **El estado de la OT no se pone a mano: sale de lo registrado** (migración
  `20261221100000`). La OT pasa sola a «En proceso» con el primer registro del
  taller (la etapa del código que marca su área, el reporte diario, un visto
  bueno de la ficha) y a «Terminada» cuando Maestranza, Producción y Acabados
  cierran su etapa con el código al 100 % (migración `20270101100000`; sin
  etapas, con `dar_por_terminada_la_ot` de Administración); el acta,
  la confirmación de la salida y la salida física las registra Administración
  (`ordenes.entregar`). Con la sesión del administrador quedan solo
  «Programada» (la OT que todavía no empieza) y el reporte de la hoja de la OT,
  que así se cargó en la entrega 3, y lo dice el comentario. Un registro puesto
  antes de tiempo mueve la OT antes de tiempo: el V°B° de un accesorio va
  después de que el taller empezó, y la última etapa del código se cierra en la
  sección donde la unidad sale (cerrada en la sección de venta, la plataforma
  quedaba «Terminada» ahí, con su trámite abierto antes que el del ITSE). La
  supervisión consulta la OT desde el 2026-12-02 (`ordenes.ver`, migración
  `20261202100000`), pero `confirmar_salida_porteria` la rechaza por su puesto
  (`es_supervision_de_area()`, migración `20261202110000`) aunque tenga
  `produccion.actividades`. El
  V°B° de los pasos de la ficha sí lo da la supervisión, desde el código, con
  `marcar_vobo_verificacion` (migración 20261129100000): si la demostración lo
  muestra hecho, va con `pg_temp.demo_como` del supervisor de cada área y esa
  función, no con un `update` a la tabla, que la política le esconde.
- **Un disparador diferido no corre hasta el `commit`**, y la demostración es
  una sola transacción. La aprobación de una OC se decide en un disparador
  diferido: sin `set constraints all immediate`, la OC se recibía y entregaba
  antes de que Gerencia la viera y quedaba «no requerida» (2026-11-27, la
  primera vuelta de los datos de compras). La sección que llama funciones con
  disparadores diferidos abre con esa línea, como hacen los checks. La que
  toca algo de lo que sale el estado de la OT (etapas del código, reportes,
  fichas, vehículos, actas) abre con `set constraints
  public.trg_ot_estados_por_revisar_al_cerrar immediate;`, con el nombre del
  disparador para no adelantar los demás diferidos: sin ella el sistema mueve
  la OT al cerrar el bloque, después de que el bloque puso sus fechas, y el
  historial queda con la hora de la carga y sin autor (2026-12-17). El paso que
  hace el sistema deja dos filas en la bitácora (el paso y su porqué, con
  `datos.automatico`): el bloque de fechas lleva las dos a la misma hora.
- **La demostración gasta números reales, así que se carga solo a propósito.**
  El archivo se detiene sin `PGOPTIONS='-c demo.base_de_prueba=si'`, que pone
  `herramientas/banco/preparar.sh`. Un párrafo que dice «solo en una base de
  prueba» no detiene a nadie: lo vio el auditor el 2026-11-27, con la guía de
  despliegue indicando correrla en la base nueva.
- `demo_como` pone la sesión del puesto, pero la carga corre como `postgres`,
  que se salta el RLS. Lo que se inserta a mano (proveedores, la factura, cada
  archivo en Storage con `pg_temp.demo_archivo`) va entre `set local role
  authenticated` y `reset role`, para que pase por la política del puesto como
  desde la pantalla y la carga se detenga si deja de aceptarlo.
- **Lo que tiene fecha se pone en su fecha al final del bloque, y los avisos con
  la hora de lo que anuncian.** Cada sección termina con un bloque bajo
  `session_replication_role = replica` que solo toca fechas (lo de días atrás,
  la tarde de su día; lo de hoy, en minutos y en orden) y una guarda que detiene
  la carga si un aviso de esta sección quedó con la hora de la carga. Lo ya
  atendido va leído; lo que espera a quien lo recibe, no. Dos cosas que
  costaron una vuelta en la entrega 2 (2026-11-28): el pago de una compra sella
  `creado_en` con `clock_timestamp()`, no con `now()`, así que ese bloque busca
  `creado_en >= now()`; y un aviso que dejó otra sección (la guía por emitir de
  compras) se marca leído aquí, cuando esta sección lo atiende. Dentro de un
  `do` todo lo que nace lleva el mismo `now()`, así que `creado_en >= now()`
  dice qué nació en esa sección; y la fecha que la base calcula de otra (la
  garantía del acta, el plazo del trámite) se pasa al llamar o se corre igual.
- **Lo que una función solo hace hoy se carga a mano para los días de atrás.**
  `marcar_asistencia` sella `now()`: el mes de asistencia va con `insert`,
  registrado por Portería. Y el DNI de `trabajadores` no se lee con
  `authenticated`: se lee antes del `set local role` (a un `jsonb`) y se usa
  después.
- **Una OT entregada ya no se engancha a su cotización**
  (`enganchar_ot_a_su_cotizacion`), y sin cotización aprobada no se factura.
  Desde la entrega 3 cada OT de la demostración nace de su cotización aprobada
  (menos la quinta, que sigue en borrador), y la factura toma esa: el enganche que
  hacía la sección de plata se quitó.
- **Una sección que depende de lo que otra agrega en una versión nueva se
  detiene en una base vieja.** La sección de compras no vuelve a correr (su
  centinela ya está), así que lo que se le sumó después no existe. El primer
  bloque del archivo mira si la base tiene órdenes pero no la cotización
  `9583-2026`, que nace con la versión de ahora, y si es así pide rehacerla antes de cargar nada (auditoría de la
  entrega 2: caía a media carga con un mensaje que no decía qué hacer).

## Numeración y datos reales

Los correlativos son los de la empresa (OT `2921-2026` global y continuo,
cotización `3568-2026`, compra `OC-0001-MW`, con número inventado: el de una
OC real no se escribe en el repositorio, que es público) vía `series_documentarias`.
Jamás burlarlos insertando números a mano: `siguiente_correlativo` está
cerrado a propósito y el check lo vigila.

**Un documento numerado no se borra nunca**, ni siquiera por el administrador:
el hueco en la serie no lo puede explicar nadie después. Se anula, y la
anulación es un dato completo —motivo obligatorio, quién y cuándo, sellados
por trigger— tras el cual el documento queda congelado como evidencia. El
patrón está en `20260101000034_anular_no_borrar.sql`: trigger propio de
anulación, `fn_..._bloquear_borrado` que siempre levanta excepción, la
política `borrar_*` eliminada y el `grant delete` revocado.

## Un aviso nuevo (`notificaciones`)

La revisión del 2026-12-23 abrió las 129 clases de aviso con la cuenta de cada
puesto y miró la base viva: 464 de 601 sin leer, y diez «Compra por aprobar» ya
decididas. Una función que manda un aviso dice cinco cosas, no una:

1. **A quién:** al puesto que puede abrir esa pantalla y hacer lo que pide
   (cruzar `roles_permisos` con la ruta). La respuesta a una persona va con
   `quien_sigue_con_esto(persona, permiso)`: si ya no tiene cuenta o cambió de
   puesto, a su puesto.
2. **Adónde:** la ruta que abre **esa** fila, con su filtro si la lista no la
   trae de entrada, `origen_tabla` y `origen_id`. La pantalla lleva
   `<IrALaTarjetaDelAviso siNoEsta="…"/>` y su fila `data-fila-de`; el prefijo
   de la fila, en `destino-aviso.ts`.
3. **Cuándo se cierra:** si pide algo, su clase va en `cerrar_avisos_cumplidos`
   y su tabla lleva `trg_avisos_cumplidos` (migración `20270115500000`). Si solo
   cuenta algo, no se cierra solo.
   «Hecho» se mira en **todo** lo que el documento debe, no en el primer papel
   que llega: la primera versión daba por pagada la OC con una factura parcial y
   por resueltas dos devoluciones con una nota de crédito (check 598). Lo que se
   puede deshacer —la venta anulada, la avería que vuelve— tiene que volver a
   avisar o no cerrarse. La cuenta que ya existe se llama, no se copia
   (`compra_facturada_entera`, `devolucion_reembolsada`, `metrado_por_linea`).
4. **A cuál reemplaza:** si se repite con otra fecha, su `familia_del_aviso`.
5. **Qué dice:** el motivo que escribió la persona va con `resumen_para_aviso`,
   nunca con `left(…, n)`, que cortaba palabras a la mitad.

Los títulos son la llave de 3 y 4: cambiar el texto de uno obliga a cambiarlo
también ahí. Los checks 596, 597 y 598 lo prueban.

Y la **vuelta atrás**: lo que se anula, se rechaza o cambia de dueño se le dice a
quien ya se había enterado. Los dieciséis avisos que faltaban eran casi todos eso
(la OT, el pago, la compra o el subcontrato anulado seguían vivos para quien los
esperaba; migración `20270115520000`, checks 599 a 601). Va en un disparador
propio, `after … when (old… is null and new… is not null)`, con su cuerpo en un
`begin … exception when others then raise warning` para que un aviso que falla no
deshaga la anulación, un solo aviso por cuenta y ninguno a quien lo hizo.
Y ese aviso también tiene su vuelta: la OT que se reabre o se reemplaza, el pago
que se vuelve a hacer y el código que se corrige lo cierran. Los auditores
encontraron cuatro que seguían diciendo «vuelve a estar por pagar» o «ya puede
salir» de algo que ya no era así. Un aviso nuevo se carga también en la
demostración con su fecha y su leído, o `datos-demo.sql` se detiene.

## Trampas

- **Una tabla con permiso por columna no entrega la columna nueva.** Desde la
  migración 20261020150000, `tipos_carroceria` se lee columna por columna (el
  precio referencial queda fuera): una columna que se le agregue no la lee
  nadie hasta su `grant select (columna) on public.tipos_carroceria to
  authenticated`, y el select que la pida cae con «permission denied». Y nunca
  se cierra así una tabla que alguna función recibe entera (`puesto(usuarios)`):
  la fila entera exige leer todas las columnas, y en `usuarios` eso tumbó la
  lista de OT para todos (se probó en el banco y se deshizo).

- **El acta (`ot_entregas`) se registra columna por columna y no se corrige por
  la API.** Es un documento numerado: desde la migración 20261221100000 la
  sesión escribe al registrarla solo lo que llena el formulario (`orden_id`,
  `recibe_nombre`, `recibe_documento`, `recibe_cargo`, `garantia_meses`,
  `conforme`, `observaciones`); el número sale de su serie, y la fecha y el
  autor, de sus valores por omisión. Un `insert` que nombre otra columna
  (`numero`, `fecha_entrega`, `entregado_por`) cae con «permission denied for
  table ot_entregas», también en la demostración y en un check que corran con
  `set local role authenticated`. Una columna nueva que el formulario deba
  llenar necesita su `grant insert (columna)`. Y `authenticated` no tiene
  `update` sobre la tabla: lo que se le escribe después (el aviso a portería)
  va por una función que corre como dueña y sella quién y cuándo.

- **Una OT puede tener varias actas: la vigente es la que no está anulada.**
  Desde la migración 20270120100000 el acta mal registrada se anula
  (`anular_acta_de_conformidad`) y se registra otra, así que toda lectura de
  `ot_entregas` por su OT lleva `anulada_en is null`, en SQL y en `src/lib/datos`
  (con PostgREST, `.is('anulada_en', null)`; en un embebido desde `ot_salidas`,
  `.is('entrega.anulada_en', null)`). Sin eso la anulada seguía facturando la
  OT o dando garantía a la unidad. La llave única es un índice parcial con el
  nombre de antes (`uq_ot_entregas_orden`): un `on conflict (orden_id)` sobre
  esa tabla lleva `where anulada_en is null` o cae, y el embebido `ot_entregas`
  desde la OT llega como lista.
- **En un disparador BEFORE, la columna `generated` llega vacía en `new`.**
  `garantia_vence` se calcula después de los BEFORE: comparar `to_jsonb(new)`
  con `to_jsonb(old)` para congelar una fila la daba siempre por cambiada. Se
  deja fuera de la comparación, como `actualizado_en`.

*(Sección viva: aquí se anota lo que salió mal al tocar el esquema. Ver `aprender`.)*

- **Una OT anulada no acepta ningún UPDATE que cambie algo** (migración
  `20261020207000`), ni del administrador ni de una migración. Un backfill sobre
  `ordenes_trabajo` lleva `where estado <> 'ANULADA'` o aborta entero en
  producción; y una cuenta de Auth que figure en una OT anulada ya no se borra,
  porque su `on delete set null` es un UPDATE.

- **Cerrar una columna con permiso por columna rompe `select *` y `%rowtype`.**
  Desde la `20261020165000`, `trabajadores.dni` no se lee con `authenticated`:
  cualquier función `security invoker`, check o script que haga `select *` de
  `trabajadores`, declare `trabajadores%rowtype` o filtre `where dni = …` cae
  con «permission denied for table trabajadores» (le pasó a
  `reporte_diario_agregar_persona` y a los checks 70 y 340). Antes de cerrar una
  columna, `grep -rn "trabajadores" supabase/migrations db/ herramientas/` y
  cambiar cada lectura por columnas explícitas; el DNI se lee por
  `rrhh_dni_de_trabajadores`.

- **Una función con permiso dentro de un cálculo interno cierra el cálculo para
  todos los que la llaman.** `codigo_interno_etapas` exige ver códigos de
  diseño, y `codigo_interno_avance_calculado` la llamaba: un `security definer`
  de Requerimientos que pidiera el avance caía igual, porque `tiene_permiso` mira
  al usuario de la sesión, no al dueño de la función. La `20261020166000` separó
  el cálculo (`codigo_interno_etapas_calculado`, sin permiso y revocado a
  `authenticated`) del envoltorio con permiso. Al reutilizar un cálculo desde
  otro puesto, buscar `exigir_`/`tiene_permiso` en toda la cadena de llamadas.

- **`next typegen` antes de `tsc`.** Sin él, TypeScript reporta decenas de
  «Cannot find name 'PageProps'» que no son errores del código y hacen perder
  media hora persiguiendo un fallo inexistente.

- **Un check sin sesión no puede aprobar una orden, y varios lo intentan.**
  Desde el blindaje (migración `013`), `ot_registrar_evento` exige
  `puede_ver_orden`, y sin usuario en la sesión eso es falso: aprobar una OT
  levanta «No puede registrar eventos en una orden que no le corresponde», que
  es lo que dispara `crear_etapas_ot`. Comprobado contra la base viva el
  2026-09-02. El armazón de un check —crear la orden, aprobarla, ponerla en
  taller— se monta **con un usuario ADMIN** (`test.crear_usuario(..., 'ADMIN',
  ...)` y `test.como_usuario`), no sin sesión y no con el rol que la prueba está
  examinando: si se monta con ese rol, al primer disparador que exija un permiso
  la prueba se cae por el armazón y no por lo que quería probar. Está arreglado
  así en `150_botones_que_no_mienten.sql`; **quedan checks anteriores que
  aprueban órdenes sin sesión y hoy no pasarían** — al tocar uno, arreglarlo con
  este patrón. Que no se note es la otra mitad del problema: `db-test.sh` no
  corre en la máquina de trabajo (ver la memoria del proyecto), así que el
  conjunto se pudre sin que nadie lo vea.

- **Storage no se borra por SQL.** Supabase protege `storage.objects` y
  `storage.buckets` con un trigger (`protect_delete`) que rechaza cualquier
  `delete` directo, aunque el bucket esté vacío: «Direct deletion from storage
  tables is not allowed. Use the Storage API instead». La migración `094` cayó
  entera por eso el 2026-09-09. Un bucket que sobra se deja sin políticas —nadie
  lee ni escribe— y se retira desde el panel de Storage; la migración solo avisa
  con `raise notice`.

- **Una columna generada se suelta antes que sus fuentes.** `drop column` de
  una columna de la que depende una `generated always as (…) stored` se niega
  sin cascade («other objects depend on it»), y el orden dentro de un mismo
  `alter table … drop column a, drop column b` no lo salva. Primero la generada,
  en su propio `alter table`; después el resto. Los índices y checks que nombran
  a la columna sí caen solos con ella. Le pasó a `materiales.codigo_almacen` en
  la `094`.

- **Una segunda llave hacia la misma tabla rompe los embebidos que no la
  nombran.** Un `select('…, reportado:usuarios(nombres)')` funciona mientras la
  tabla tenga una sola llave hacia `usuarios`; al sumarle otra —`revisado_por`,
  en la `097`— PostgREST ya no sabe cuál seguir y la consulta entera falla. Si
  además el código no lanza ese error, la pantalla sale vacía y nadie se entera:
  el diario de la pestaña «Actividades» se quedó en blanco en producción hasta
  que se vio en la revisión. **Antes de sumar una llave foránea, buscar en
  `src/` los embebidos hacia esa tabla** (`grep "usuarios("`) y nombrar la llave
  (`usuarios!tabla_columna_fkey(…)`) o leer de una vista que ya traiga el nombre.

- **`after update of columna` mira el SET, no lo que cambió.** Un disparador
  `after update of corregido_en` no corre cuando esa columna la escribe otro
  disparador BEFORE (`fn_reporte_revision` pone `corregido_en := now()`): la
  lista de columnas se compara con el `SET` de la sentencia, y el UPDATE del
  supervisor solo trae `avance_pct`. La migración `111` nació así y la prueba
  con rol real dio cero avisos (2026-09-16). Cuando la columna la pone un
  BEFORE, el disparador va `after update` a secas y decide adentro con
  `new.x is distinct from old.x`.

- **`create or replace view` sin `with (security_invoker = true)` le borra la
  opción.** Postgres reemplaza las opciones de la vista por las que trae la
  sentencia, así que redefinirla para cambiar un `where` la deja corriendo como
  su dueño, por encima del RLS, sin ningún error. Le pasó a
  `v_compras_credito_sin_comprobante` en la `20261016602000` y solo lo vio
  `get_advisors` («Security Definer View») ya en producción. Al redefinir una
  vista, copiar también su `with (...)`; el check `98` falla si alguna queda sin él.

- **Cambiar qué significa una columna cambia la pantalla que la formatea.** La
  fecha de la línea del gasto del mes en `codigo_interno_lineas` pasó del 1 del
  mes al día de registro (para el tipo de cambio, migración `20261017300000`), y
  el Costeo seguía mostrándola con `periodo()`: decía «10/2026» junto a un gasto
  de setiembre. Ninguna verificación lo ve, porque el tipo no cambió. Antes de
  cambiar el valor de una columna que ya se muestra, buscar en `src/` quién la
  lee (`grep -n "l.fecha\|'GASTOS_DEL_MES'"`) y mirar esa pantalla.

- **Un avance que se mide por partes no se vuelve a contar en el promedio.** En
  la `20261020100000` el plano con peso aportaba su parte de la unidad y, además,
  su actividad entraba al promedio de su etapa, que mide el resto: ponerle 25 %
  a un plano subía la unidad de 33 a 49 sin trabajo nuevo, y los checks lo daban
  por bueno porque sus cifras esperadas se calcularon con la misma regla. Lo vio
  el auditor, no la prueba. Cuando una cifra sale de dos partes, escribir en el
  check la cuenta a mano con lo que **no** debe entrar en cada parte, y que la
  pantalla pinte las partes que da la base en vez de recalcularlas.
  Volvió a pasar con el stock (sección 8 de la `20261020196000`): una salida con
  un RQ de PLANTA hacia una unidad se le descontaba al RQ por su línea y a la
  unidad por su código, y sacar 2 bajaba lo separado en 4. Un movimiento que
  lleva dos llaves de dueño se reparte entre ellos una sola vez; el check 416 lo
  prueba con la existencia, lo libre y lo de cada código escritos a mano antes
  y después.
  Y el reparto **se anota en el movimiento al registrarlo**
  (`movimientos_materiales.de_la_unidad`), no se recalcula al leer. La primera
  versión lo deducía después con lo que el RQ es hoy, y una revisión dio seis
  contraejemplos: marcar el RQ «Listo», corregir su código o devolver parte
  cambiaba lo ya descontado sin ningún movimiento, y el orden de dos salidas de
  la misma línea dependía del alfabeto. Si una cuenta depende del estado de otro
  documento en el momento del movimiento, ese estado se congela en el movimiento.
  **Y las filas de antes de esa columna se anotan una vez, en la misma
  migración, no se estiman al leer.** Con `de_la_unidad` se estimó al leer tres
  vueltas seguidas y las tres fallaron: cada función que la usaba daba otra
  cifra (lo libre subía), y la estimación cambiaba con lo que pasaba después
  (un ingreso para la unidad, el código del RQ corregido). Se arregló con
  `anotar_salidas_de_antes()`, que es idempotente. La condición de qué filas
  anotar se mira **con el estado que tenían al moverse**, no con el de hoy: un
  RQ cuyo código se corrigió después quedaba fuera, y el historial de
  `audit_log` dice qué código tenía (la octava vuelta lo encontró). Si la regla
  no se puede reconstruir exacta, se dice en qué casos difiere y hacia dónde,
  sin prometer un sentido que no se probó («lo libre menor, nunca mayor» salió
  falso dos vueltas seguidas), y se prueba con los datos que de verdad hay:
  buscar quién escribe las columnas de las que depende (`grep` en las
  migraciones) y poner en el check el caso común, el raro y el límite conocido.

- **Dos caminos que se excluyen se cierran desde los dos lados, en cada entrada.**
  En la `20261020210000` la OC con boleta empezó a pagarse directo, y la función
  del pago rechazaba la OC con factura registrada; pero nada impedía lo inverso:
  registrar la factura de una OC que Tesorería ya había pagado directo, y pagarla
  otra vez por Cuentas por pagar. Los checks pasaban porque solo probaban el
  sentido que se había escrito; lo vieron los dos auditores. Cuando una regla dice
  «o esto o lo otro», listar **cada** sentencia que puede crear la segunda mitad
  (insertar, devolver una fila quitada, cambiar la llave, pasar a REGISTRADA,
  pagar) y poner la guarda en un disparador propio de cada tabla, sin lista de
  columnas; y en el check, una prueba que falle por cada una de esas puertas.

- **Una función que la aplicación llama por `rpc` devuelve columnas con nombre.**
  Con `returns setof uuid`, Supabase entrega una lista de valores y el banco una
  lista de objetos: `new Set(data)` funcionaba en uno y en el otro no encontraba
  nada, y el desplegable «Factura que anexó Logística» volvía a ofrecer una
  factura ya registrada (2026-10-21, lo cazó `probar-oc-de-varios-rq.mjs`). Se
  escribe `returns table (documento uuid)` y se lee `fila.documento`, como
  `rrhh_codigos_internos`: igual en los dos.

- **Una función que va en un índice se escribe distinto que las demás.** En la
  `20261020210000` las claves `clave_proveedor` y `clave_numero_comprobante` van
  en índices de expresión, y la revisión de la sexta vuelta cazó dos fallos que
  ningún check veía:
  - Se les quitó el `execute` a `authenticated`, como a todo ayudante interno, y
    Postgres evalúa la expresión del índice **con el rol que escribe**: Logística
    no podía anexar una factura ni Contabilidad dar de alta un comprobante
    («permission denied for function»). Los checks que escribían sin `set local
    role authenticated` pasaban. A esas funciones (y a las que ellas llaman) no
    se les revoca el `execute` del rol que escribe en la tabla.
  - Son `immutable`, y Postgres guarda en el índice lo que devolvían al
    escribirse cada fila: si otra migración les cambia el cuerpo con `create or
    replace`, el índice sigue con los valores viejos y la búsqueda por la clave
    no encuentra la fila, sin error. La migración que cambia el cuerpo hace
    `reindex index` de cada índice que la usa.

- **Un `check … not valid` no perdona a las filas viejas: se vuelve a mirar en
  cada `update`.** `not valid` solo se salta la comprobación al crearlo; la
  primera vez que una fila de antes se toca, tiene que cumplirla. En la
  `20261020210000` la factura anexada antes de pedir número no se podía anular
  (el `update` que pone `anulado_en` caía en la regla del número). Al poner una
  regla nueva sobre filas que ya existen, preguntarse qué `update` legítimo les
  queda (anular, corregir) y dejarlo fuera de la regla en la misma expresión
  (`anulado_en is not null or …`), con su prueba en el check sobre una fila
  insertada como era antes.
  Y cuando todo `update` de la fila vieja es legítimo, no hay qué dejar fuera:
  en la `20261022141500` el «archivo de 0 bytes no entra» como CHECK dejó la
  cotización vieja con PDF vacío sin poder rechazarse, aprobarse ni corregirse,
  aunque el UPDATE no tocara esa columna (lo vieron los auditores el
  2026-10-22). Entonces va como disparador `before insert or update of
  <columnas>` que juzga solo el valor nuevo o el que cambió
  (`fn_archivo_no_vacio`), y el check prueba con una fila vieja sembrada con
  `session_replication_role = replica`. El tamaño que juzga es el que guardó
  Storage (`storage.objects.metadata->>'size'`), no el que manda el navegador:
  quien llama a la función puede declarar 4096 bytes de un archivo vacío, o no
  declarar nada. El disparador anota el tamaño real encima del declarado.

- **Una línea de RQ no es de un solo material.** `requerimiento_lineas.material_id`
  es lo que se pidió, pero Logística puede comprar otro
  (`orden_compra_material_detalles.material_id`, otra marca u otra medida) y
  Almacén puede entregar otro del mismo almacén (`registrar_salida_material` solo
  exige el almacén). Todo cálculo de stock por línea —lo separado, lo que llegó,
  lo entregado— cuenta lo comprado en el material comprado y descuenta lo
  entregado de la línea entera, sea del material que sea. Si se filtra por el
  material pedido, lo comprado queda libre y lo pedido separado de más, o lo que
  no salió queda separado para siempre en un RQ ya atendido. En
  `stock_libre_en_almacen` (migración `20261020195000`) el auditor lo encontró
  dos veces, una por cada lado; el check 414 tiene los dos casos: compra de otra
  marca y entrega con otro material. Al escribir el check de algo por línea de
  RQ, incluir siempre una línea comprada y entregada con un material distinto
  del pedido.

- **Redefinir una función que producción pudo cambiar a mano.** Una migración
  que lleva la función entera pisa sin aviso un arreglo pegado en el editor de
  Supabase. Antes de reemplazarla, mirar `md5(replace(prosrc, E'\r', ''))`
  contra el texto que el repositorio conoce (antes o después del cambio) y
  detenerse con un mensaje si no es ninguno (`20261022160000`). `prosrc` se
  guarda tal cual, y `create or replace` conserva los permisos.
- **Una función que nombra una OC no da `coalesce(numero, referencia)`.** La OC de
  antes de la serie OC-…-MW no tiene número de la casa, y su referencia es la
  cotización del proveedor, con la forma de un número de OC («OC-0621»). Diez
  funciones la daban en el lugar del número y la pantalla no podía saberlo: el
  conductor y Supervisión no leen la tabla de compras para averiguarlo, y el
  kardex guardaba «OC-0621» como documento para siempre (migraciones
  `20261022220000` y `20261023130000`). Una función que devuelve la OC da el
  número tal cual (vacío en la de antes de la serie) **y** la referencia aparte,
  y la pantalla la nombra con `nombreDeOc`; si no puede sumar la columna (sin
  soltar la función no se cambia su `returns table`), da el nombre armado con
  `public.nombre_de_oc(numero, referencia)` y lo dice en `comment on function`,
  porque el nombre de la columna ya no lo dice. La guarda de la `20261023130000`
  y el check 434 miran todas las funciones de la base: una copiada de una
  versión vieja se detiene ahí.
- **Un `case` como condición de un `if` de plpgsql va entre paréntesis.**
  `if v.tipo = case when … end then` no compila («syntax error at or near
  then»): el `then` del `if` se lee como parte del `case`. Se escribe
  `if v.tipo = (case when … end) then` (le pasó a la `20261023200000`).
- **Un parámetro nuevo con valor por omisión hace ambigua la llamada vieja.**
  Con `guardar_caja` de nueve y otra de diez con `p_alta boolean default
  false`, PostgREST no sabe cuál elegir para una llamada con nueve nombres y
  responde con error (PGRST203). La nueva va sin valor por omisión y la vieja
  queda como envoltorio `language sql` que llama a la nueva; la acción manda
  los diez y, mientras producción no tenga la migración, reintenta con nueve
  si recibe PGRST202 (`20261023200000`, `tesoreria/caja-diaria/acciones.ts`).
- **Un disparador diferido sobre una tabla de trabajo impide alterarla en la
  misma transacción.** Con un evento diferido pendiente, `alter table` cae con
  «cannot ALTER TABLE … because it has pending trigger events», y eso hace
  `pruebas_limpiar` (apaga y prende disparadores alrededor de sus borrados) y
  cualquier migración que escriba filas y después altere la tabla. La primera
  versión de la `20261221100000` puso disparadores diferidos en catorce tablas y
  en `ordenes_trabajo`, y cayó el check 501. Lo que tiene que correr «al cerrar
  la transacción» va en una tabla propia que siempre queda vacía
  (`ot_estados_por_revisar`): las tablas de trabajo llevan un disparador
  corriente que anota la llave en una lista de la transacción y deja una fila
  en esa tabla, y el único disparador diferido es el de ella, que atiende la
  lista y borra su fila. El check 581 altera dos tablas con la señal pendiente.
- **Un cambio que debe verse «del sistema» no se reconoce por una marca sola.**
  La marca de la transacción (`set_config(…, true)`) la puede escribir quien
  llegue a ejecutar SQL con su sesión. En la `20261221100000` la marca del
  estado que sale de lo registrado vale solo si además `current_user` no es
  `authenticated`, `anon` ni `service_role`, es decir, dentro de una función
  del sistema; por eso el disparador que la lee es `security invoker` (como
  dueño, `current_user` sería siempre el dueño). El check 581 lo prueba con la
  marca puesta a mano por Administración y por el administrador.
