# Guía de despliegue

Pasos para poner Metal-Work en marcha desde cero. Cada paso se puede hacer sin
conocimientos de programación salvo donde se indica.

---

## 1. Crear el proyecto de Supabase

Supabase factura por **organización**, no por proyecto. Cada organización tiene su
propio plan, y no se pueden mezclar proyectos de pago y gratuitos en la misma.

En una organización de plan **Pro** cada proyecto suma cómputo a la factura
(~10 USD/mes). En una de plan **Free** los proyectos no tienen costo: se tiene
derecho a **dos proyectos gratuitos**, y ese límite se cuenta aparte de los
proyectos que ya haya en organizaciones de pago.

### Crear la organización gratuita

1. Entra a [supabase.com/dashboard](https://supabase.com/dashboard).
2. Arriba a la izquierda, abre el **selector de organización** y elige
   **New organization**. También se llega directo a
   [supabase.com/dashboard/new](https://supabase.com/dashboard/new).
3. Ponle un nombre (por ejemplo `Metal-Work`) y **deja el plan Free**, que viene
   seleccionado por defecto. No pide tarjeta.

### Crear el proyecto dentro de esa organización

4. Comprueba que arriba a la izquierda esté seleccionada la organización nueva.
5. **New project**:
   - Nombre: `Metal-Work`
   - Región: `South America (São Paulo)` es la más cercana desde Perú
   - Contraseña de base de datos: **guárdala**, la pide el respaldo
     (`scripts/respaldar.mjs`)
6. Espera a que termine de aprovisionarse (unos minutos).

El **project ref** es la cadena que aparece en la URL del panel:
`https://supabase.com/dashboard/project/`**`xxxxxxxxxxxxxxxxxxxx`**

### Qué tener en cuenta del plan Free

| Límite | Free | Pro |
| --- | --- | --- |
| Base de datos | 500 MB por proyecto | 8 GB incluidos |
| Archivos (Storage) | 1 GB | 100 GB incluidos |
| Transferencia mensual | 5 GB | 250 GB incluidos |
| Pausa por inactividad | **Sí** | No |
| Copias de seguridad automáticas | No | Sí |

Dos advertencias que importan para este sistema:

- **El límite de 1 GB de archivos es el que se llena primero.** Las fotos de
  avance del taller pesan varios MB cada una. Para probar el sistema sobra; para
  usarlo a diario con registro fotográfico, se queda corto en pocos meses.
- **En el plan Free los proyectos se pausan por inactividad.** Si el taller deja
  de usar el sistema unos días, hay que reactivarlo a mano desde el panel.

Nada de esto obliga a decidir hoy: **un proyecto se puede transferir de una
organización a otra** sin rehacer nada. Lo sensato es arrancar en Free, y mover
el proyecto a la organización Pro cuando el sistema ya esté en uso real.
Se hace desde *Project Settings → General → Transfer project*.

---

## 2. Aplicar el esquema

**No se usa `supabase db push`.** Compara los números de los archivos con los que
guarda producción, que no coinciden (muchas migraciones se anotaron allá con
otro número), y para seguir propone marcar unas trescientas como revertidas y
volver a aplicar las viejas, entre ellas la `20260101000062`, que vacía las OT,
las unidades y los materiales. Un `migration repair` o un `--include-all` contra
producción no se aceptan nunca.

En un proyecto nuevo y vacío tampoco sirve: se detiene en la `20260101000042`,
que pide una sede registrada. Hoy ningún guion arma un proyecto nuevo de
Supabase; el orden que funciona en local es el de `./scripts/db-test.sh`, todas
las migraciones con una sede creada antes de esa, y en Supabase no se ha probado.

### Aplicar una migración en producción

Una sola a la vez, con el «ok» del dueño y fuera del horario del taller:

1. Probarla en local: `./scripts/db-test.sh`, y su pantalla en el banco.
2. Respaldar lo que toca, y guardarlo fuera del repositorio: si cambia o borra
   datos, esas filas; si redefine una función, su texto de antes.
   `node scripts/respaldar.mjs` baja todos los datos y archivos donde haya
   conexión directa, pero no el texto de las funciones.
3. Mandar ese archivo por la Management API de Supabase, que lo corre entero o no
   corre nada. `REF` es el project ref y `SUPABASE_ACCESS_TOKEN`, el token
   personal de quien despliega, que ya está en su entorno:

   ```bash
   REF=<project-ref>
   ARCHIVO=supabase/migrations/<numero>_<nombre>.sql
   en_produccion() {
     jq -Rs '{query: .}' | curl -sS --fail-with-body -X POST \
       "https://api.supabase.com/v1/projects/$REF/database/query" \
       -H "Authorization: Bearer $SUPABASE_ACCESS_TOKEN" \
       -H 'Content-Type: application/json' --data-binary @-
   }
   en_produccion < "$ARCHIVO"
   ```

   Si no llega una respuesta clara (un corte, un 5xx), pudo haber entrado: se
   mira en la base antes de repetirla o de anotarla.

4. Si entró, anotarla con **el mismo número del archivo**:

   ```bash
   NUMERO=$(basename "$ARCHIVO" .sql)
   echo "insert into supabase_migrations.schema_migrations (version, name)
         values ('${NUMERO%%_*}', '${NUMERO#*_}');" | en_produccion
   ```

5. Guardar una copia del archivo en la carpeta `migraciones-produccion` del
   proyecto.
6. Comprobar que hizo lo que dice, no solo que no dio error, y mirar los avisos
   de seguridad del panel de Supabase.

---

## 3. Configurar la aplicación

En el panel de Supabase, **Project Settings → API**, copia los tres valores:

```bash
cp .env.example .env.local
```

Y complétalo:

| Variable | De dónde sale |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | anon / public key |
| `SUPABASE_SERVICE_ROLE_KEY` | service_role key — **nunca se comparte ni se sube al repositorio** |

---

## 4. Crear la empresa y el primer usuario

En el panel de Supabase → **Authentication → Users → Add user**:
crea la cuenta con el correo y la contraseña del administrador, y **copia su
User UID**.

Después, en **SQL Editor**, ejecuta esto reemplazando los valores:

```sql
-- Datos de la empresa
insert into public.empresa (ruc, razon_social, nombre_comercial, direccion, telefono, correo)
values ('20xxxxxxxxx', 'RAZÓN SOCIAL S.A.C.', 'Nombre comercial',
        'Dirección del taller', '01xxxxxxx', 'contacto@empresa.com.pe');

-- Taller principal
insert into public.sedes (codigo, nombre, direccion)
values ('PRIN', 'Planta principal', 'Dirección de la planta');

-- Perfil del administrador (pega el User UID copiado arriba)
insert into public.usuarios (id, nombres, apellidos, correo, rol_id, sede_id)
select '<USER-UID-COPIADO>', 'Nombre', 'Apellido', 'correo@empresa.com.pe',
       r.id, s.id
  from public.roles r, public.sedes s
 where r.codigo = 'ADMIN'
 limit 1;
```

Ya puedes entrar al sistema con ese correo y contraseña.

---

## 5. Cargar datos de ejemplo (opcional, solo en una base de prueba)

Para recorrer el sistema en una base de prueba, aparte de la de la empresa:

```bash
PGOPTIONS='-c demo.base_de_prueba=si' psql "$URL_DE_LA_BASE_DE_PRUEBA" -f db/demo/datos-demo.sql
```

Carga cinco clientes con su flota, una cotización en cada estado y seis órdenes,
cinco nacidas de ellas (una ya entregada, con su factura cobrada y su costeo
esperando el cierre del mes en Códigos internos), con lo de Diseño, el avance del taller, calidad, garantías, trámites,
averías y los vehículos en la planta, y un circuito de compras y
almacén: requerimientos, órdenes de compra y de servicio y subcontratos en cada
estado. Trae también la plata y el personal: facturas de compra y de venta,
cajas con sus días cerrados, pagos y cobros, asistencia, reportes diarios,
planillas diarias y mensuales y los gastos generales. No toca nada de lo que
ya exista y se puede ejecutar varias veces; si la base tiene la
demostración de una versión anterior, se detiene y pide rehacerla.

Sus documentos toman números de las series reales, y un documento numerado no
se borra nunca: por eso el archivo se detiene si no lleva la marca
`demo.base_de_prueba`. La base de producción se prepara aparte, sin la demo.

---

## 6. Publicar en Vercel

1. En [vercel.com](https://vercel.com) → **Add New → Project** → importa el
   repositorio de GitHub.
2. En **Environment Variables**, carga las tres variables del paso 3.
3. **Deploy**.
4. Copia la URL que te da Vercel y regístrala en Supabase, en
   **Authentication → URL Configuration**, tanto en *Site URL* como en
   *Redirect URLs*. Sin esto el inicio de sesión no funciona en producción.

## 6b. Avisos en el celular

Con esto los avisos de la campana llegan también al celular con la aplicación
cerrada (migración `20261210200000`). Sin estos pasos el sistema funciona igual:
los avisos se quedan en la campana. Las claves las genera y las guarda quien
despliega con las herramientas de Supabase, sin imprimirlas ni pegarlas en
ningún chat ni documento (lo pidió StudioGRCI el 2026-12-09).

1. **Claves VAPID.** El par de Metal Work ya existe: la pública está en
   `src/lib/dominio/avisos-celular.ts` (`CLAVE_PUBLICA_AVISOS`) y la privada solo
   en los secretos de la función (`VAPID_PRIVADA`, junto a `VAPID_PUBLICA` y
   `VAPID_CONTACTO`, puestos el 2026-12-09). Solo en un proyecto nuevo se genera
   otro par (`npx web-push generate-vapid-keys`), y entonces se cambia también la
   pública del código: si no coinciden, la prueba dice «rechazó las claves del
   sistema (403)».
2. **La clave entre la base y la función, la función y el Vault**, de una sola
   vez: la clave nace en una variable, va a los dos lados sin salir en pantalla
   y se borra al final. Lo corre quien despliega, después de aplicar la
   migración (el Vault y pg_net ya están en Supabase). `REF` es el id del
   proyecto y `SUPABASE_ACCESS_TOKEN`, el token personal de la cuenta de
   Supabase, que ya está en el entorno de quien despliega. Todo va en un
   subshell que se detiene en el primer fallo, y el Vault se actualiza si ya
   tenía la clave: correrlo otra vez deja la misma clave en los dos lados.

   ```bash
   (
     set -euo pipefail
     REF=<id del proyecto>
     CLAVE=$(openssl rand -base64 32)   # solo letras, números, + / =: entra tal cual entre comillas simples
     URL="https://$REF.supabase.co/functions/v1/avisos-al-celular"
     # Con un config.toml que no puede leer, la CLI no despliega y aun así sale
     # con 0 (pasó con el del repositorio, que decía Postgres 16): se despliega
     # desde una carpeta aparte y se exige que diga «Deployed Functions».
     APARTE=$(mktemp -d); mkdir -p "$APARTE/supabase/functions"
     cp -r supabase/functions/avisos-al-celular "$APARTE/supabase/functions/"
     printf '[functions.avisos-al-celular]\nverify_jwt = false\n' > "$APARTE/supabase/config.toml"
     (cd "$APARTE" && "$OLDPWD/node_modules/.bin/supabase" functions deploy avisos-al-celular \
        --project-ref "$REF" --no-verify-jwt --use-api) | grep -q 'Deployed Functions'
     npx supabase secrets set --project-ref "$REF" AVISOS_SECRETO="$CLAVE" > /dev/null
     PONER="do \$\$ declare v uuid; begin select id into v from vault.secrets where name = '%s'; if v is null then perform vault.create_secret('%s', '%s'); else perform vault.update_secret(v, '%s'); end if; end \$\$;"
     printf "{\"query\":\"$PONER $PONER\"}" \
       avisos_celular_secreto "$CLAVE" avisos_celular_secreto "$CLAVE" \
       avisos_celular_url "$URL" avisos_celular_url "$URL" |
       curl -sS --fail-with-body -o /dev/null -X POST \
         "https://api.supabase.com/v1/projects/$REF/database/query" \
         -H "Authorization: Bearer $SUPABASE_ACCESS_TOKEN" -H 'Content-Type: application/json' \
         --data-binary @-
     unset CLAVE
     echo 'Función, secreto y Vault puestos.'
   )
   ```

   La función va sin verificación de JWT porque la llama la base con su propia
   clave (`supabase/config.toml` ya lo dice, y la bandera lo repite). Si algo
   falla a medias, se corre entero otra vez: la clave nueva reemplaza a la
   anterior en los dos lados.
3. **Comprobar en la base**, sin ver la clave:
   `select name from vault.secrets where name like 'avisos_celular_%'` da las dos,
   y `select public.envio_al_celular_configurado()` da `true`.
4. **Comprobar** con «Enviarme uno de prueba» en el menú «Más» del celular:
   - «Salió a tu celular»: listo.
   - «El aviso de prueba no salió. …»: lo dice el servicio de avisos (las claves
     VAPID, el celular).
   - «…todavía no está configurado…»: falta el Vault del paso 2, o pg_net.
   - «…a los 20 segundos todavía no se sabe si salió…»: la base llamó a la
     función y la función no anotó nada. Casi siempre es la clave del paso 2
     distinta en los dos lados (la función contesta 401), la función sin
     desplegar o con JWT, o la URL del Vault mal escrita. La respuesta de cada
     llamada queda en `net._http_response` (`status_code`, `content`).
5. **Avisar a la gente** que active los avisos en su celular desde «Más».

Solo se manda a los servicios de avisos de Google, Apple, Mozilla y Microsoft
(`es_servicio_de_avisos` en la base y la misma lista en la función). Si se cambia
el par VAPID, cada persona tiene que volver a activar los avisos en su celular.

---

## 7. Dar de alta al resto del equipo

Por cada persona, en **Authentication → Users → Add user**, y luego en el
SQL Editor:

```sql
insert into public.usuarios
  (id, nombres, apellidos, correo, rol_id, sede_id, es_operario, costo_hora)
select '<USER-UID>', 'Nombre', 'Apellido', 'correo@empresa.com.pe',
       r.id, s.id, false, 0
  from public.roles r, public.sedes s
 where r.codigo = 'JEFE_TALLER'      -- ver la tabla de roles del README
   and s.codigo = 'PRIN';
```

Para un operario: `es_operario = true` y `costo_hora` con su costo real por
hora, que es lo que alimenta el costeo de mano de obra.

Los códigos de rol disponibles son `ADMIN`, `GERENTE`, `JEFE_TALLER`,
`SUPERVISOR`, `CALIDAD`, `ALMACENERO`, `COMPRADOR`, `VENDEDOR`, `COSTOS`,
`OPERARIO` y `CONSULTA`. El README explica qué puede hacer cada uno.

---

## Orden recomendado para empezar a usarlo

1. **Configuración**: empresa, sedes y usuarios (pasos 4 y 7).
2. **Catálogos**: revisar tipos de carrocería y etapas de fabricación, y
   ajustar las horas estándar a la realidad del taller.
3. **Materiales**: cargar el catálogo y hacer un ingreso inicial de almacén con
   las existencias actuales, para que el kardex arranque cuadrado.
4. **Clientes y unidades**: los clientes activos con sus vehículos.
5. **Órdenes de trabajo**: abrir las órdenes en curso, indicando el avance de
   cada etapa para que el sistema refleje el estado real del taller.
6. **Partes diarios**: desde el primer día, para que las horas empiecen a
   valorizarse.
