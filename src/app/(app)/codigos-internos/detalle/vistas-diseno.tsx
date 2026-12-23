import { AvisoSinCronograma, AvisoSinEntreAreas } from '@/components/codigo-interno/cronograma'
import { ListaEtapas, resumenEtapas } from '@/components/codigo-interno/etapas'
import { TablaComparada, TablaListaDiseno, TablaLoPedido } from '@/components/codigo-interno/materiales'
import { ListaPlanos } from '@/components/codigo-interno/planos'
import { Tarjeta, TarjetaCabecera, TarjetaCuerpo } from '@/components/ui/tarjeta'
import { SinDatos } from '@/components/ui/tabla'
import {
  datosDelCronograma,
  etapasDeCodigo,
  historialDePlano,
  listaDeMateriales,
  loPedidoDelCodigo,
  materialesComparados,
  planosDeCodigo,
} from '@/lib/datos/diseno-codigos'
import { limitePorVencer } from '@/lib/datos/limite-por-vencer'
import { etapasEntreAreas, otTerminadasSinEtapas, responsablesDeEtapas } from '@/lib/datos/tiempos-entrega'
import { enumerar } from '@/lib/dominio/entre-areas'
import { hoyLima } from '@/lib/format'

/**
 * Lo que Diseño carga por código, a la vista de Gerencia: las etapas con su
 * semáforo, los planos de cada área con quién los recibió, y la lista de
 * materiales contra lo comprado y lo salido. Solo lectura: lo escribe Diseño y
 * lo marca el supervisor del área.
 */

export async function VistaEtapas({ codigo }: { codigo: string }) {
  // El cronograma, encadenado a las etapas: no espera a las demás consultas.
  const leerEtapas = etapasDeCodigo(codigo)
  const [etapas, cronograma, planos, limite, responsables, entreAreas] = await Promise.all([
    leerEtapas,
    leerEtapas.then(datosDelCronograma, () => null),
    planosDeCodigo(codigo),
    limitePorVencer(),
    responsablesDeEtapas(codigo),
    // Lo que espera a Recursos Humanos (la etapa por confirmar, el plazo). Pide
    // la misma puerta que las etapas: si falla igual, se anota y la lista sale
    // sin eso, y el cronograma dice «fuera del plazo de su etapa».
    etapasEntreAreas(codigo).catch((e: unknown) => {
      console.error('Código interno: no se pudo leer qué etapas esperan a Recursos Humanos.', e)
      return null
    }),
  ])
  const hoy = hoyLima()
  // Sin etapas porque Administración ya dio por terminada su OT, no hay nada que esperar de Recursos Humanos.
  const terminadas =
    etapas.length === 0
      ? await otTerminadasSinEtapas(codigo)
          .then((ots) => Object.values(ots).flat())
          .catch((e: unknown) => {
            console.error('Código interno: no se pudo leer si Administración dio por terminada la OT.', e)
            return []
          })
      : []
  return (
    <Tarjeta>
      <TarjetaCabecera
        titulo="Etapas de la unidad"
        descripcion={etapas.length > 0 ? `${resumenEtapas(etapas, hoy)}.` : undefined}
        ayuda="Las reparte Recursos Humanos, una por área, con su fecha comprometida; el supervisor de cada área arma dentro su cronograma de actividades, conectado o no a los planos de Diseño, y marca cuándo empezó y terminó cada una. El avance sale de su reporte diario. Una etapa cuenta como vencida, una sola vez, si ella o una de sus actividades pasó su fecha."
      />
      <TarjetaCuerpo>
        {etapas.length === 0 ? (
          <SinDatos
            compacto
            titulo={terminadas.length > 0 ? 'Este código no tiene etapas' : 'Este código todavía no tiene etapas'}
            descripcion={
              terminadas.length > 0
                ? `Administración dio por ${terminadas.length === 1 ? 'terminada la OT' : 'terminadas las OT'} ${enumerar(terminadas)} sin ellas.`
                : 'Las reparte Recursos Humanos en «Tiempos de entrega», una por área.'
            }
          />
        ) : (
          <>
            {cronograma === null && <AvisoSinCronograma />}
            {entreAreas === null && <AvisoSinEntreAreas />}
            <ListaEtapas
              etapas={etapas}
              hoy={hoy}
              limite={limite}
              responsables={responsables}
              conPlanosConPeso={planos.some((p) => !p.anulado_en && (p.peso ?? 0) > 0)}
              cronograma={cronograma ? { dias: cronograma.dias } : undefined}
              planosDe={cronograma?.planosDe}
              entreAreas={entreAreas ?? undefined}
            />
          </>
        )}
      </TarjetaCuerpo>
    </Tarjeta>
  )
}

export async function VistaPlanos({ codigo }: { codigo: string }) {
  const planos = await planosDeCodigo(codigo)
  const historial = new Map(await Promise.all(planos.filter((p) => p.revisiones > 1).map(async (p) => [p.id, await historialDePlano(p.id)] as const)))
  return (
    <Tarjeta>
      <TarjetaCabecera
        titulo="Planos"
        ayuda="Los planos que cargó Diseño para cada área de producción, con su revisión vigente y si el área ya la recibió."
      />
      <TarjetaCuerpo>
        {planos.length === 0 ? (
          <SinDatos compacto titulo="Diseño todavía no cargó planos para este código" />
        ) : (
          <ListaPlanos planos={planos} historial={historial} />
        )}
      </TarjetaCuerpo>
    </Tarjeta>
  )
}

export async function VistaMateriales({ codigo }: { codigo: string }) {
  const [comparados, lineas, pedido] = await Promise.all([materialesComparados(codigo), listaDeMateriales(codigo), loPedidoDelCodigo(codigo)])
  return (
    <>
      <Tarjeta className="overflow-hidden">
        <TarjetaCabecera
          titulo="Lo que lleva la unidad contra lo comprado y lo salido"
          ayuda="La lista de Diseño, material por material, frente a las OC para este código (también las que esperan a Gerencia, menos las rechazadas y las anuladas) y a lo que salió del almacén para él (menos lo devuelto). De una OC que junta varios códigos va solo la parte de este, en proporción a lo que le faltaba: puede salir con decimales. «Con reemplazo»: Logística compró otra marca u otra medida, y debajo dice cuánto. «Reemplazo»: el que va en su lugar. Si ese también está en la lista de Diseño, «Solo reemplazo» es que lo suyo todavía no se compra, y «También reemplaza», que una parte va por el otro."
        />
        <TablaComparada materiales={comparados} />
      </Tarjeta>
      <Tarjeta className="overflow-hidden">
        <TarjetaCabecera titulo="Lista de materiales de Diseño" ayuda="Línea por línea, con el plano del que sale cada una." />
        <TablaListaDiseno lineas={lineas} />
      </Tarjeta>
      <Tarjeta className="overflow-hidden">
        <TarjetaCabecera titulo="Lo que pidieron las áreas" ayuda="Los requerimientos con este código, menos los anulados." />
        <TablaLoPedido lineas={pedido} />
      </Tarjeta>
    </>
  )
}
