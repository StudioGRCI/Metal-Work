# Manuales de uso por puesto

Arma el manual en PDF de cada puesto (A4, el que se entrega con la cuenta) desde el banco local, con
la cuenta de prueba del puesto. Reemplaza a los manuales del 28 de noviembre, cuyo armador no quedó
guardado en ningún lado: por eso este vive en el repositorio.

```bash
# El banco arriba (herramientas/banco/) y next dev en 3111, como para los videos.
BANCO_CLAVE='…' node herramientas/manuales/armar.mjs                   # los 23
BANCO_CLAVE='…' node herramientas/manuales/armar.mjs almacen logistica  # los que se nombran
```

Los PDF quedan en `salida/` (no se sube al repositorio). El Drive no acepta más de 7 MB por archivo: el que pase se achica con
`python3 herramientas/manuales/achicar-pdf.py <pdf> <pdf-para-el-drive> 1400 62` (recomprime las capturas). Entra por `../videos/scripts/captura.mjs`,
que solo acepta el banco local: ninguna captura sale de producción ni lleva datos reales.

## Antes de armar: lo que la demostración no trae

Hay manuales que necesitan ver algo que el banco recién preparado no tiene. Los de
mantenimiento y tributos lo dejan hecho por la pantalla, con la cuenta de cada puesto y con datos
inventados; el de las reglas, directo en la base del banco. Se corren una vez, después de preparar el
banco y antes de los videos de tributos; correrlos otra vez no repite nada.

```bash
BANCO_CLAVE='…' node herramientas/manuales/preparar-reglas.mjs
BANCO_CLAVE='…' node herramientas/manuales/preparar-mantenimiento.mjs
BANCO_CLAVE='…' node herramientas/manuales/preparar-tributos.mjs
```

| Guion | Qué deja | Lo necesitan |
| --- | --- | --- |
| `preparar-reglas.mjs` | Las reglas como en producción: la aprobación de compras encendida, desde S/ 0, y la revisión diaria de los tiempos de entrega ya corrida | Tesorería y Recursos Humanos: sin esto arman, pero sus capturas dicen que la regla está apagada y que la revisión nunca corrió |
| `preparar-mantenimiento.mjs` | Una OT de mantenimiento aprobada, con su vehículo en la planta. Sin ella la pantalla sale vacía y no existe «Nuevo RQ» ni «Reportar el día» | Mantenimiento de unidades: sin esto no arma |
| `preparar-tributos.mjs` | Tres órdenes de pago de tributos: una espera a Gerencia, una espera a Tesorería y una rechazada. Sin ellas no salen «Aprobar», «Registrar el pago» ni «Volver a emitir» | Contabilidad, Gerencia y Tesorería: sin esto no arman |

## Qué sale solo y qué se escribe

- **Sale de la pantalla**: el menú del puesto en su orden, el título de cada pantalla, su «Para qué
  sirve» (el texto del ícono ⓘ), los botones de su encabezado y su captura. Al cambiar una pantalla
  basta volver a correrlo.
- **Se escribe en `puestos/<puesto>.mjs`**: la ficha de la cuenta, para qué es el puesto, las tres
  columnas (qué ve, qué registra, qué no le toca), lo nuevo y cada tarea paso a paso. Una tarea puede
  llevar su captura (`ruta` y `antes`, que abre la ventana), también con otra cuenta (`cuenta`).
- En el texto, `**negrita**` y `[[Botón]]`. Cada `[[Botón]]` se busca en las pantallas que se
  recorrieron: si no aparece, el armado avisa y termina con error. El que el banco no muestra hoy
  (no hay nada por autorizar) va en `botonesSinVer`, con el porqué.
- `soloRutas`, `sinDashboard` y `sinReportar` sirven para los manuales que no son de un puesto
  (Garantías, Ingeniería) o que son la mitad de una cuenta (Mantenimiento de equipos y de unidades).
- `secciones` con `alFinal: true` y `tabla` dan «Lo que conviene saber» y «Cómo va…».
- Lo común a todos (la portada, la campana, «Esta pantalla no se pudo abrir», cómo reportar) está en
  `plantilla.mjs`: se corrige una vez ahí, no en cada puesto. Ahí va también la fecha de la versión.
  «Lo nuevo desde tu manual anterior» no lleva fecha: el manual anterior de cada puesto es de un día distinto.
- «Lo nuevo» es lo que cambió desde el manual anterior. Al sacar una versión se quita lo que ya estaba en
  la pasada; si todavía sirve, su sitio es la tarea o la columna a la que pertenece.

Cuando un PR cambia lo que hace un puesto, su `puestos/*.mjs` se pone al día en el mismo PR (lo nuevo y
la tarea), y se vuelven a armar los manuales de los puestos que toca.
