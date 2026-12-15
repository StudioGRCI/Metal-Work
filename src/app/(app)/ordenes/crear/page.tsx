import { EncabezadoPagina } from '@/components/estructura/encabezado-pagina'
import { EnlaceBoton } from '@/components/ui/enlace-boton'
import { SinDatos } from '@/components/ui/tabla'
import { Tarjeta } from '@/components/ui/tarjeta'
import { cotizacionParaCrearOt, fichaDePlantilla, plantillasParaLaOt, type FichaDePlantilla, type PlantillaParaLaOt } from '@/lib/datos/crear-ot'
import { exigirPermiso } from '@/lib/sesion'
import { createClient } from '@/lib/supabase/server'

import { FormularioCrearOt } from './formulario'

export const metadata = { title: 'Crear la OT' }

const FORMA_DE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const MIGAS_BASE = [{ titulo: 'Cotización', ruta: '/cotizaciones/pdf' }]

/**
 * La OT hecha en el sistema desde la cotización aprobada (plan de las OT en el
 * sistema, entrega 1; StudioGRCI, 15/12/2026): el número sale solo de la serie,
 * la ficha técnica parte de la plantilla de la carrocería y Administración la
 * ajusta. El PDF lo arma el sistema, sin precios ni forma de pago. Subir el PDF
 * hecho a mano sigue en la tarjeta de la cotización, por si pasa algo.
 */
export default async function PaginaCrearOt({ searchParams }: PageProps<'/ordenes/crear'>) {
  await exigirPermiso('ordenes.crear')
  const params = await searchParams
  const id = typeof params.cotizacion === 'string' && FORMA_DE_ID.test(params.cotizacion) ? params.cotizacion : null
  const pedida = typeof params.unidad === 'string' ? Number(params.unidad) : NaN

  // El número y las plantillas no dependen de la cotización: van a la vez.
  const supabase = await createClient()
  const [cotizacion, numero, plantillas] = await Promise.all([
    id ? cotizacionParaCrearOt(id) : null,
    supabase.rpc('numero_de_la_proxima_ot'),
    plantillasParaLaOt().catch(() => null),
  ])
  const noSePuede = motivoParaNoCrear(cotizacion)
  if (!cotizacion || noSePuede) {
    return (
      <>
        <EncabezadoPagina migas={[...MIGAS_BASE, { titulo: 'Crear la OT' }]} titulo="Crear la OT" />
        <Tarjeta>
          <SinDatos
            enTabla={false}
            titulo={noSePuede?.titulo ?? 'No se encontró la cotización'}
            descripcion={noSePuede?.descripcion ?? 'Abre la cotización aprobada desde Cotización y toca «Crear la OT».'}
            accion={
              <EnlaceBoton href="/cotizaciones/pdf" variante="contorno">
                Ir a Cotización
              </EnlaceBoton>
            }
          />
        </Tarjeta>
      </>
    )
  }

  const elegida = plantillaPropuesta(plantillas ?? [], cotizacion.tipoCarroceriaId)
  const ficha: FichaDePlantilla | null = elegida ? await fichaDePlantilla(elegida.id).catch(() => null) : null
  // La propuesta que no se pudo leer se dice: la ficha en blanco parecía que la carrocería no tenía plantilla.
  const fichaQueFallo = elegida && !ficha ? elegida.nombre : null
  const unidad = cotizacion.libres.includes(pedida) ? pedida : (cotizacion.libres[0] ?? 1)

  return (
    <>
      <EncabezadoPagina
        migas={[...MIGAS_BASE, { titulo: cotizacion.numero }, { titulo: 'Crear la OT' }]}
        titulo={`Crear la OT de la cotización ${cotizacion.numero}`}
        descripcion={
          <>
            <span className="font-medium text-texto uppercase">{cotizacion.cliente ?? 'Cliente sin nombre'}</span>
            {cotizacion.carroceria ? ` · ${cotizacion.carroceria}` : ''}
            {cotizacion.cantidadUnidades > 1 ? ` · ${cotizacion.cantidadUnidades} unidades, ${cotizacion.faltan === 1 ? 'falta 1 OT' : `faltan ${cotizacion.faltan} OT`}` : ''}
          </>
        }
        ayuda="La OT se hace aquí y el sistema arma su PDF: el número sale solo, la ficha técnica parte de la plantilla de la carrocería y la ajustas a lo que pidió el cliente. El PDF no lleva precios ni forma de pago, así que el taller la ve tal cual. Si algo falla, en la tarjeta de la cotización sigue «Subir el PDF de la OT»."
      />
      <FormularioCrearOt
        cotizacion={cotizacion}
        numero={numero.error ? null : (numero.data ?? null)}
        unidad={unidad}
        plantillas={plantillas}
        plantillaInicial={ficha ? (elegida?.id ?? null) : null}
        fichaInicial={ficha}
        fichaQueFallo={fichaQueFallo}
      />
    </>
  )
}

/** Por qué esta cotización no admite crear su OT, o null si sí. */
function motivoParaNoCrear(c: Awaited<ReturnType<typeof cotizacionParaCrearOt>>) {
  if (!c) return null
  if (c.archivada) return { titulo: `La cotización ${c.numero} está archivada`, descripcion: 'Desarchívala en Cotización si la venta sigue.' }
  if (c.estado !== 'APROBADA') {
    return { titulo: `La cotización ${c.numero} todavía no está aprobada`, descripcion: 'Su OT se crea cuando Gerencia la apruebe.' }
  }
  if (c.faltan <= 0 || c.libres.length === 0) {
    return {
      titulo: c.cantidadUnidades > 1 ? `Las ${c.cantidadUnidades} unidades de la ${c.numero} ya tienen su OT` : `La cotización ${c.numero} ya tiene su OT`,
      descripcion: 'Búscala en Órdenes de trabajo.',
    }
  }
  return null
}

/** La plantilla con la que nace la ficha: la predeterminada de la carrocería, o la primera de ella. */
function plantillaPropuesta(plantillas: PlantillaParaLaOt[], carroceria: string | null) {
  const suyas = carroceria ? plantillas.filter((p) => p.tipoCarroceriaId === carroceria) : []
  return suyas.find((p) => p.predeterminada) ?? suyas[0] ?? null
}
