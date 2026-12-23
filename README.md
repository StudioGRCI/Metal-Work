# Metal-Work

Sistema de gestión para una empresa de fabricación y reparación de carrocerías:
tolvas de volquete, plataformas, furgones, cisternas, camas bajas y
repotenciaciones.

Cubre el flujo vigente: Ventas registra el PDF que se envió al cliente,
Gerencia lo revisa, Administración carga la orden de trabajo en PDF y Diseño
prepara la ficha, los planos y el desglose de materiales. El taller reporta el
avance por unidad. La cotización comercial se prepara fuera del sistema; sus
importes no se copian a la orden ni se muestran a los trabajadores.

## Qué resuelve

| Pregunta del día a día | Dónde se responde |
| --- | --- |
| ¿En qué va la tolva del cliente X? | Tablero y detalle de la orden, con avance por etapa |
| ¿Por qué está parada esa orden? | Bitácora de la OT, con el motivo y quién la pausó |
| ¿Qué reportó cada área hoy, y quién no reportó? | El día en el taller |
| ¿Qué lleva esta unidad y a qué plano va? | El desglose de materiales de Diseño en la orden |
| ¿Qué le hicieron a la unidad que entró sin orden? | Unidades sin orden, con su reporte diario y sus fotos |
| ¿Quién aprobó este cambio y cuándo? | Historial de auditoría de cada registro |

## Arquitectura

```
Next.js 16 (App Router, Server Components)
        │
        ├── Server Actions ──┐
        │                    │
        └── @supabase/ssr ───┤
                             ▼
                    Supabase (Postgres 17)
                    ├── RLS por rol y permiso
                    ├── Reglas de negocio en triggers y funciones
                    ├── Auth
                    └── Storage (fotos de avance)
```

**Las reglas de negocio viven en la base de datos.** Una orden no se cierra con
etapas abiertas, no se entrega sin acta de conformidad ni sin la liberación de
Tesorería, las actividades de un área no pesan más de 100 % y un reporte de
avance no pasa del 100 % de su actividad. Se cumplen venga el cambio de la
aplicación, de un script o del panel de Supabase.

**Trazabilidad por diseño.** Cada cambio queda en `audit_log` con los campos que
realmente cambiaron; los eventos de negocio, en `ot_bitacora`. Ninguna de las
dos admite modificación ni borrado.

## Puesta en marcha

### Requisitos

- Node.js 20 o superior
- Un proyecto de Supabase (plan gratuito basta para empezar)
- `psql` si quieres ejecutar las pruebas del esquema en local

### Instalación

```bash
npm install
cp .env.example .env.local     # completa las claves de tu proyecto Supabase
```

Las claves están en el panel de Supabase, en **Project Settings → API**:

| Variable | Dónde se usa |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Navegador y servidor |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Navegador y servidor |
| `SUPABASE_SERVICE_ROLE_KEY` | Solo servidor: alta de usuarios y tareas de administración |

`SUPABASE_SERVICE_ROLE_KEY` ignora RLS. Nunca debe llegar al navegador ni
subirse al repositorio.

### El esquema

En una base local de prueba lo arma `./herramientas/banco/preparar.sh`, con los
datos de demostración (`herramientas/banco/README.md`). En producción se aplica
una migración a la vez: `docs/DESPLIEGUE.md`, «Aplicar una migración en
producción». **No se usa `supabase db push`**: propone marcar como revertido el
historial de producción y volver a aplicar migraciones viejas, una de las cuales
vacía la base. Hoy ningún guion arma un proyecto nuevo de Supabase.

### Primer usuario

Los usuarios no se registran solos: los crea el administrador. Para el primero,
crea la cuenta en **Authentication → Users** del panel de Supabase y luego
inserta su perfil desde el editor SQL:

```sql
insert into public.usuarios (id, nombres, apellidos, correo, rol_id)
select '<uuid-de-auth-users>', 'Nombre', 'Apellido', 'correo@empresa.com.pe', id
  from public.roles where codigo = 'ADMIN';
```

Y registra los datos de la empresa:

```sql
insert into public.empresa (ruc, razon_social)
values ('20xxxxxxxxx', 'RAZÓN SOCIAL S.A.C.');

insert into public.sedes (codigo, nombre) values ('PRIN', 'Planta principal');
```

### Datos de demostración

Para recorrer el sistema en una base de prueba, nunca en la de la empresa:

```bash
PGOPTIONS='-c demo.base_de_prueba=si' psql "$URL_DE_LA_BASE_DE_PRUEBA" -f db/demo/datos-demo.sql
```

Sin esa marca el archivo se detiene antes de cargar nada. El banco local
(`herramientas/banco/preparar.sh`) la pone solo.

Carga un taller de ejemplo, cada paso con la función real y el puesto que lo
da: cinco clientes con sus unidades y contactos, una cotización en cada estado
(por revisar, aprobada, rechazada, corregida y anulada) y seis órdenes de trabajo,
cinco nacidas de ellas —dos en proceso, una pausada por falta de material, una
programada, una en borrador sin cotización y una terminada y entregada con su
acta, su factura cobrada y su costo cerrado—. Trae también lo de Diseño (etapas,
planos, DXF, la lista de materiales, evaluaciones e informes), el avance del
taller, calidad, garantías, trámites, averías, los vehículos en la planta,
compras y almacén, la plata y el personal. El script es idempotente y no toca
nada de lo que ya exista.

Trae además un circuito de compras y almacén, con dos o tres documentos en cada
estado: seis proveedores; dieciséis requerimientos, de «por revisar» a «entregado»
(uno con faltante) y anulados; veinte órdenes de compra en cada paso, de la
aprobación de Gerencia (aprobadas, rechazadas, anuladas) al recojo del conductor
y la validación en el kardex; doce órdenes de servicio, de por aprobar a
conformes; seis subcontratos vigentes, terminados y anulados; y el kardex con
su saldo inicial, stock mínimo y un conteo. Se cargan con las funciones reales
y la sesión de cada puesto, así que **sus números salen de las series de
verdad** (OT, RQ, OC, OS) y, como todo documento numerado, no se borran: por eso
la marca de base de prueba.

Y la plata y el personal: Contabilidad registra cinco facturas de compra (una
pagada, dos en parte, una por pagar y dos vencidas, una de ellas en parte),
emite cinco guías de remisión (una anulada), dos notas de crédito y seis
facturas de venta (tres cobradas, dos a cuenta, una de ellas vencida, y una
anulada);
Tesorería lleva tres cajas, abiertas hace un mes, con los movimientos de las
dos últimas semanas y días cerrados (uno con diferencia), paga compras con
factura y con boleta, servicios con su detracción, dos recibos por honorarios
(otros dos esperan) y dos planillas diarias, y deja anulados un cobro, un pago
y un movimiento; RR. HH. tiene un mes de asistencia con tardanzas y una falta,
reportes diarios validados, horas extras, permisos, observaciones, pagos de
oficina y dos planillas, una cerrada y repartida entre las OT y otra en
borrador; y Administración, los gastos generales de este mes y del anterior.
Los puestos nuevos (Contabilidad, Tesorería, RR. HH.) tienen su ficha de
demostración.

### Desarrollo

```bash
npm run dev          # http://localhost:3000
npm run verificar    # tipos de Next, TypeScript, ESLint y números de migración; funciona en Windows sin WSL
npm run build        # compilación de producción
```

## Despliegue en Vercel

1. Importa el repositorio en Vercel.
2. Define las variables de entorno de Supabase.
3. Añade el dominio de Vercel en **Authentication → URL Configuration** de
   Supabase, tanto en *Site URL* como en *Redirect URLs*.

El proyecto no necesita configuración adicional: Next.js detecta el App Router
y las Server Actions automáticamente.

## Base de datos

Las migraciones están en `supabase/migrations/` y se aplican en orden:

| Migración | Contenido |
| --- | --- |
| `0001_nucleo` | Empresa, sedes, usuarios, roles, permisos, correlativos, auditoría |
| `0002_comercial` | Clientes, unidades y tipos de carrocería |
| `0003_ordenes_trabajo` | Órdenes, etapas, partes diarios, calidad, entregas, bitácora |
| `0004_almacen` | Materiales, kardex valorizado, requerimientos, compras |
| `0006_documentos` | Repositorio documental versionado y línea de tiempo |
| `0007_rls` | Políticas de seguridad a nivel de fila |
| `0008_seed_base` | Roles, permisos, series, catálogos del rubro |
| `0009_storage` | Políticas de Supabase Storage para los archivos |

### Pruebas del esquema

Las reglas de negocio se prueban contra un Postgres real, no contra dobles:

```bash
# Levantar un Postgres de pruebas (una sola vez)
initdb -D /var/lib/pgtest -U postgres --auth=trust
pg_ctl -D /var/lib/pgtest -o "-p 5433 -k /tmp -c jit=off" start   # sin JIT, como Supabase

./scripts/db-test.sh
```

El script recrea la base, aplica el shim de Supabase, todas las migraciones y
después las comprobaciones de `db/test/checks/`. Cubren el ciclo de vida de las
órdenes, la ficha y los planos, la salida de la unidad y las políticas de
seguridad con el rol `authenticated` real.

### Tipos de TypeScript

```bash
./scripts/generar-tipos.sh                              # desde la base local
PGURL="postgresql://..." ./scripts/generar-tipos.sh      # desde Supabase
```

Genera `src/types/database.ts` leyendo el catálogo de Postgres. No necesita
Docker, a diferencia de `supabase gen types`.

## Roles

| Rol | Qué puede hacer |
| --- | --- |
| Administrador | Todo, incluida la configuración y el historial de auditoría |
| Gerencia | Revisa cotizaciones PDF y consulta el avance de las órdenes |
| Jefe de taller | Planifica, libera y controla la ejecución de las órdenes |
| Jefe de producción | Recibe el avance diario de las tres áreas, arma sus listas y programa |
| Supervisor | Arma la lista de actividades de su área y reporta su avance; hay uno por área |
| Diseño e ingeniería | Ficha técnica, planos y desglose de materiales |
| Administración | Emite la orden de trabajo y libera documentos a Tesorería |
| Comercial | Clientes, unidades y subida de cotizaciones PDF |
| Operario | Reporta el avance de su área |
| Solo consulta | Lectura sin poder modificar nada |

Los roles de almacén, compras, calidad y costos siguen en el catálogo, sin
cuentas activas: sus módulos se retiraron.

Los permisos se editan por rol en `roles_permisos`, sin tocar código.

## Módulos

| Módulo | Qué permite hacer |
| --- | --- |
| **Tablero** | Estado del taller: órdenes abiertas, en proceso, pausadas, atrasadas y urgentes |
| **Cotización en PDF** | Carga del documento comercial, revisión de Gerencia y vínculo con su orden de trabajo |
| **Carrocerías y materiales** | Lo que la casa ya fabricó con su ficha lista, y el catálogo del que Diseño arma el desglose |
| **Órdenes de trabajo** | Registro desde el PDF de la OT, ficha de taller, etapas y plazos por área, hoja de Diseño, materiales, actividades por área, avance y trazabilidad |
| **Avance en taller** | Una tarjeta por unidad: dónde está, hace cuánto no se toca, qué la traba y las fotos del día; y las unidades que entraron sin orden |
| **El día en el taller** | Lo que reportó cada área ese día, y quién no reportó |
| **Clientes y unidades** | Ficha del cliente con su flota, contactos e historial de órdenes |
| **Personal** | Altas con su acceso, puestos y áreas |
| **Configuración** | Días de taller, feriados con siembra nacional, y los catálogos a la vista |

## Estructura del proyecto

```
src/
├── app/
│   ├── (app)/              Pantallas con sesión iniciada
│   │   ├── page.tsx        Tablero del taller
│   │   ├── ordenes/        Órdenes de trabajo
│   │   ├── clientes/       Clientes y sus unidades
│   │   ├── cotizaciones/   Registro, revisión y emisión de OT desde PDF
│   │   ├── carrocerias/    Las carrocerías de la casa con su ficha
│   │   ├── materiales/     El catálogo chico de Diseño
│   │   ├── avance/         Tablero por unidad, el día en el taller, unidades sin orden
│   │   └── personal/       Altas de personal y sus accesos
│   ├── ingresar/           Inicio de sesión
│   └── auth/               Cierre de sesión
├── components/
│   ├── avance/             Línea de avance de una unidad y selector de fotos
│   ├── estructura/         Navegación y encabezados
│   └── ui/                 Componentes base
├── lib/
│   ├── acciones.ts         Traducción de errores de Postgres
│   ├── datos/              Consultas a la base
│   ├── dominio/            Estados y etiquetas del negocio
│   └── supabase/           Clientes de navegador y servidor
└── types/database.ts       Generado desde el esquema

supabase/migrations/        Esquema de la base de datos
db/demo/                    Datos de demostración
db/test/                    Shim de Supabase y pruebas del esquema
scripts/                    Utilidades de desarrollo
```

## Convenciones

- El esquema y la interfaz están en español, igual que el vocabulario del
  taller: una tolva es una tolva y una OT es una OT.
- Las cantidades usan el dominio `cantidad` (4 decimales), porque una plancha
  se pesa en kilos con fracción.
- Los documentos no se borran: se anulan, dejando constancia del motivo.
- La cotización y la orden llegan como documentos PDF. El sistema conserva su
  archivo, las revisiones y el vínculo entre ambos; no calcula un precio de
  venta dentro de la aplicación.
- Toda tabla nueva debe declarar sus políticas RLS; la migración `0007` falla si
  alguna queda sin protección, y también si alguna queda con RLS activo pero sin
  políticas, que la volvería inaccesible sin avisar.
- Los campos que rellena un trigger (correlativos, número de versión) se
  declaran anulables con un `CHECK` que los exige. Postgres evalúa
  los `CHECK` después de los triggers `BEFORE`, así que la garantía se mantiene
  y la aplicación no tiene que inventar valores.
- Los archivos se suben directo del navegador a Storage. Un documento colgado de
  una orden se guarda bajo `ot/{orden_id}/…`, y las políticas de Storage se
  apoyan en esa ruta para heredar la visibilidad de la orden.
- Los plazos se cuentan en días de taller, no en días de calendario: la empresa
  declara qué días de la semana trabaja y la tabla `feriados` guarda el resto.
  El Jueves y el Viernes Santo se calculan, porque se mueven cada año.
- Las fechas se muestran en hora de Lima, corra donde corra el servidor. Una
  fecha sin hora —la de una factura— se muestra tal cual, sin convertirla: es un
  día del calendario, no un instante.
- Una función nueva nace abierta a todo el mundo, y en Supabase eso significa
  abierta a internet. Hay que cerrarla; `db/test/checks/98_puertas_cerradas.sql`
  falla si alguna queda suelta.
- La firma de un documento es de quien firma: entra por `firmar_documento()` y
  la política de `aprobaciones` mira el nombre, no el permiso.
