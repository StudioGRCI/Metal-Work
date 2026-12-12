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

Cuando un PR cambia lo que hace un puesto, su `puestos/*.mjs` se pone al día en el mismo PR (lo nuevo y
la tarea), y se vuelven a armar los manuales de los puestos que toca.
