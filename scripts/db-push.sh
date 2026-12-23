#!/usr/bin/env bash
# Este guion ya no aplica nada: dice cómo se aplican hoy las migraciones.
#
# Corría `supabase db push`, que compara los números de los archivos con los que
# guarda producción. No coinciden (muchas se anotaron allá con otro número), y lo
# que la herramienta propone para seguir es marcar como revertidas unas
# trescientas y volver a aplicar las viejas, entre ellas la 20260101000062, que
# vacía las OT, las unidades y los materiales (supervisión del 2026-12-23, estr4).
cat >&2 <<'FIN'
db-push.sh ya no aplica migraciones, y `supabase db push` no se usa en este
proyecto: propone marcar como revertido el historial de producción y volver a
aplicar migraciones viejas, una de las cuales vacía la base. Si pide un
`migration repair` o un `--include-all`, no lo hagas.

En producción se aplica una sola migración a la vez, con el «ok» del dueño y
fuera del horario del taller.
Los pasos están en docs/DESPLIEGUE.md, «Aplicar una migración en producción».
FIN
exit 1
