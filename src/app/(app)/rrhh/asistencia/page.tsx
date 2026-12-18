import { ChevronLeft, ChevronRight } from 'lucide-react'
import Link from 'next/link'

import { EncabezadoPagina } from '@/components/estructura/encabezado-pagina'
import { personaPorConfirmar } from '@/lib/datos/reglas-entre-areas'
import { listarTrabajadores, marcasDelDia, marcasPorConfirmarDelDia, personasPorConfirmar } from '@/lib/datos/rrhh'
import { REGLAS_DE_PERSONAL } from '@/lib/dominio/seguir-sin-esperar'
import { diaVecino, fechaValida } from '@/lib/dominio/rrhh'
import { fechaLarga, hoyLima } from '@/lib/format'
import { editaComoRrhh, exigirPermiso, puede } from '@/lib/sesion'

import { Marcador } from './marcador'

export const metadata = { title: 'Asistencia del personal' }

export default async function PaginaAsistencia({ searchParams }: PageProps<'/rrhh/asistencia'>) {
  const perfil = await exigirPermiso(['asistencia.marcar', 'asistencia.ver'])
  // Marca la portería; el administrador mira (migración 20261020169000).
  const marca = editaComoRrhh(perfil, 'asistencia.marcar')
  const consulta = puede(perfil, 'asistencia.ver')
  const params = await searchParams
  const hoy = hoyLima()
  // El portero marca hoy; quien consulta puede moverse de día.
  const fecha = consulta && fechaValida(params.fecha) ? params.fecha : hoy
  const esHoy = fecha === hoy

  // Quien no tiene ficha en Personal (regla 30): si no se pudo leer, la lista
  // sigue como antes y se dice arriba de ella.
  const [personal, marcas, porConfirmar] = await Promise.all([
    listarTrabajadores('activos'),
    marcasDelDia(fecha),
    Promise.all([personasPorConfirmar(), marcasPorConfirmarDelDia(fecha), personaPorConfirmar(REGLAS_DE_PERSONAL.asistenciaPorConfirmar)])
      .then(([personas, marcasPc, ofrece]) => ({ personas, marcas: marcasPc, ofrece }))
      .catch((e: unknown) => {
        console.error('[asistencia] No se pudo leer lo que está por confirmar:', e)
        return null
      }),
  ])
  const vigentes = marcas.filter((m) => m.anulado_en === null)
  const ingresos = vigentes.filter((m) => m.tipo === 'INGRESO')
  const tarde = ingresos.filter((m) => m.es_tardanza)

  return (
    <>
      <EncabezadoPagina
        titulo={esHoy ? 'Asistencia de hoy' : 'Asistencia'}
        ayuda={
          marca
            ? 'Toca «Ingreso» cuando la persona entra y «Salida» cuando se va. La hora la pone el sistema; si entra después de su hora, queda la tardanza. Apenas entra la marca, arriba sale de quién fue y a qué hora, con el botón para anularla si no era. «Dentro ahora» y «Todavía no llegan» son para mirar: se marca desde «Todos».'
            : 'Lo que marcó la portería cada día, con las tardanzas. El descuento sale del mes, en «Tardanzas».'
        }
        migas={[{ titulo: 'Recursos Humanos' }, { titulo: 'Asistencia' }]}
      />

      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          {consulta && (
            <Link
              href={`/rrhh/asistencia?fecha=${diaVecino(fecha, -1)}`}
              aria-label="Día anterior"
              className="inline-flex size-11 items-center justify-center rounded-lg border border-borde text-texto-suave hover:text-texto sm:size-9"
            >
              <ChevronLeft aria-hidden className="size-4" />
            </Link>
          )}
          <p className="px-1 text-sm font-medium text-texto">{fechaLarga(fecha)}</p>
          {consulta && !esHoy && (
            <Link
              href={`/rrhh/asistencia?fecha=${diaVecino(fecha, 1)}`}
              aria-label="Día siguiente"
              className="inline-flex size-11 items-center justify-center rounded-lg border border-borde text-texto-suave hover:text-texto sm:size-9"
            >
              <ChevronRight aria-hidden className="size-4" />
            </Link>
          )}
        </div>
        <p className="text-xs text-texto-suave" aria-live="polite">
          <span className="tabular">{ingresos.length}</span> de <span className="tabular">{personal.length}</span> con ingreso
          {tarde.length > 0 && (
            <>
              {' '}
              · <span className="tabular">{tarde.length}</span> {tarde.length === 1 ? 'tardanza' : 'tardanzas'}
            </>
          )}
        </p>
      </div>

      {porConfirmar === null && (
        <p role="status" className="mb-3 rounded-xl bg-aviso-suave p-3 text-sm text-texto" data-por-confirmar-sin-leer>
          No se pudo leer a la gente por confirmar (la que marcó Portería sin ficha en Personal). La lista del personal sigue
          aquí; vuelve a cargar la pantalla en un momento.
        </p>
      )}

      <Marcador
        // Otro día es otra lista: sin esto, Next deja montado el marcador al
        // cambiar ?fecha= y la lista elegida hoy («Dentro ahora») seguía puesta
        // en el día anterior, vacía y sin pastillas para volver.
        key={fecha}
        personal={personal.map((p) => ({
          id: p.id,
          nombres: p.nombres,
          apellidos: p.apellidos,
          cargo: p.cargo,
          hora_entrada: p.hora_entrada,
          hora_salida: p.hora_salida,
        }))}
        marcas={marcas}
        marca={marca}
        // Anula RR. HH., cualquier día; la portería, las de hoy. Quien solo
        // consulta, y el administrador, miran (migración 20261020169000).
        anula={editaComoRrhh(perfil, 'rrhh.personal') || (editaComoRrhh(perfil, 'asistencia.marcar') && esHoy)}
        esHoy={esHoy}
        buscaPorDni={marca || puede(perfil, 'rrhh.personal')}
        porConfirmar={porConfirmar}
      />
    </>
  )
}
