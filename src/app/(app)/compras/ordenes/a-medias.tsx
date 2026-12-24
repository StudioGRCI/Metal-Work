'use client'

import { useState } from 'react'

import { useAvisar } from '@/app/(app)/requerimientos/atencion/avisos'
import { Boton } from '@/components/ui/boton'
import { PieDeVentana } from '@/components/ui/pie-de-ventana'
import { Ventana } from '@/components/ui/ventana'
import { cuentaDelMaterial, losRequerimientos, repartoPorRequerimiento, restoDeAhora, type MaterialDeLaCompra, type Resto } from '@/lib/dominio/compra-a-medias'
import { useEnvio } from '@/lib/envio'
import { cantidad } from '@/lib/format'

import { cambiarLoQueNoSeCompra } from './acciones'
import { LoQueNoSeCompra, RepartoPorRequerimiento } from './lo-que-no-se-compra'

/**
 * Los materiales de una OC que compra menos de lo que piden sus requerimientos:
 * lo que quedó por comprar en otra orden, y lo que no compra nadie porque se dijo
 * «con esto alcanza». Quien la generó lo cambia aquí, también con la OC ya
 * recibida (`cambiar_lo_que_no_se_compra`, migración 20270122120000); la cantidad
 * y el total de la OC no se tocan.
 */
export function ComprasAMedias({ id, compra, materiales, className }: { id: string; compra: string; materiales: MaterialDeLaCompra[]; className?: string }) {
  const [abierta, setAbierta] = useState(false)
  const avisar = useAvisar()
  const sinComprar = materiales.some((m) => cuentaDelMaterial(m).corto > 0)
  return (
    <div className={className} data-a-medias={compra}>
      <ul className="space-y-0.5 text-xs">
        {materiales.map((m) => {
          const { aparte, corto, sobra } = cuentaDelMaterial(m)
          const u = m.unidad ? ` ${m.unidad}` : ''
          return (
            <li key={m.detalle} className="break-words">
              {/* Suave: pudo decirse «con esto alcanza», y entonces no espera a nadie. */}
              {corto > 0 && (
                <span className="block text-texto-suave">
                  Compró menos: {corto === 1 ? 'falta' : 'faltan'} {cantidad(corto)}
                  {u} de {m.material} para {losRequerimientos(m.insumos.filter((i) => !i.aparte))}, y ninguna orden {corto === 1 ? 'lo compra' : 'los compra'}.
                </span>
              )}
              {aparte > 0 && (
                <span className="block text-aviso">
                  No alcanzó: {aparte === 1 ? 'queda' : 'quedan'} {cantidad(aparte)}
                  {u} de {m.material} por comprar en otra orden ({losRequerimientos(m.insumos.filter((i) => i.aparte))}).
                  {sobra > 0 && ` Esta ya compra ${cantidad(sobra)}${u} de más: caben en ella.`}
                </span>
              )}
            </li>
          )
        })}
      </ul>
      <Boton
        type="button"
        variante="contorno"
        tamano="sm"
        className="mt-1.5"
        onClick={() => setAbierta(true)}
        aria-label={`${sinComprar ? 'Comprar lo que falta' : 'Cambiar lo que queda por comprar'} de la ${compra}`}
        data-cambiar-lo-que-falta
      >
        {sinComprar ? 'Comprar lo que falta' : 'Cambiar lo que falta'}
      </Boton>
      <Ventana
        abierta={abierta}
        alCerrar={() => setAbierta(false)}
        titulo={`Lo que no compra la ${compra}`}
        descripcion="Di qué pasa con lo que esta orden no alcanza a comprar. Su cantidad y su total no cambian."
        ancho="md"
      >
        <CambiarLoQueFalta
          id={id}
          materiales={materiales}
          alCancelar={() => setAbierta(false)}
          // La fila se pone al día y la línea puede irse, con la ventana y lo que decía.
          alQuedarEnDuda={() => avisar(`No llegó la respuesta al cambiar lo que no compra la ${compra}. Mira cómo quedó en su fila; si sigue igual, vuelve a intentarlo.`, true)}
          alTerminar={(mensaje) => {
            setAbierta(false)
            avisar(mensaje)
          }}
        />
      </Ventana>
    </div>
  )
}

/** Cómo está hoy lo que la orden no compra de ese material. */
function comoEstaAhora(m: MaterialDeLaCompra) {
  const { aparte, corto } = cuentaDelMaterial(m)
  const u = m.unidad ? ` ${m.unidad}` : ''
  return [
    aparte > 0 && `${cantidad(aparte)}${u} por comprar en otra orden`,
    corto > 0 && `${cantidad(corto)}${u} que ninguna orden compra`,
  ]
    .filter(Boolean)
    .join(' y ')
}

function CambiarLoQueFalta({
  id,
  materiales,
  alCancelar,
  alTerminar,
  alQuedarEnDuda,
}: {
  id: string
  materiales: MaterialDeLaCompra[]
  alCancelar: () => void
  alTerminar: (mensaje: string) => void
  alQuedarEnDuda: () => void
}) {
  // Cada material viene como está hoy, y solo viaja el que la persona cambia: «con esto alcanza» no se
  // deshace por entrar a cambiar otro. Con uno solo sin comprar, se abrió para comprarlo y viene elegido.
  const [restos, setRestos] = useState<Record<string, Resto>>(() => {
    const [unico] = materiales
    return materiales.length === 1 && cuentaDelMaterial(unico).corto > 0 ? { [unico.detalle]: 'DESPUES' } : {}
  })
  // Una parte por comprar y otra que no compra nadie: no viene elegida ninguna.
  const restoDe = (m: MaterialDeLaCompra) => restos[m.detalle] ?? restoDeAhora(m)
  const { alEnviar, enviando, error } = useEnvio(cambiarLoQueNoSeCompra, (r) => alTerminar(r.mensaje ?? 'Listo.'), { corrige: true, alQuedarEnDuda })
  const lineas = materiales.flatMap((m) => {
    const { aparte, corto } = cuentaDelMaterial(m)
    const resto = restoDe(m)
    return resto && (resto === 'DESPUES' ? corto : aparte) > 0 ? [{ detalle_id: m.detalle, resto }] : []
  })
  return (
    <form onSubmit={alEnviar} className="space-y-4">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="lineas" value={JSON.stringify(lineas)} />
      {materiales.map((m) => {
        const { pedido, aparte, corto, sobra } = cuentaDelMaterial(m)
        const queda = Math.round((aparte + corto) * 1000) / 1000
        const compra = Math.round((pedido - queda) * 1000) / 1000
        return (
          <div key={m.detalle} className="space-y-2">
            <p className="text-sm font-medium break-words text-texto">{m.material}</p>
            <p className="text-xs text-texto-suave" data-ahora>
              Ahora: {comoEstaAhora(m)}.
            </p>
            <RepartoPorRequerimiento partes={repartoPorRequerimiento(restoDe(m) === 'ALCANZA' ? null : compra, m.insumos)} unidad={m.unidad} />
            <LoQueNoSeCompra
              nombre={`a-medias-${m.detalle}`}
              compra={compra}
              falta={pedido}
              queda={queda}
              sobra={sobra}
              unidad={m.unidad}
              deOficina={m.insumos.every((i) => i.deOficina)}
              valor={restoDe(m)}
              alCambiar={(resto) => setRestos((r) => ({ ...r, [m.detalle]: resto }))}
            />
          </div>
        )
      })}
      <PieDeVentana
        error={error}
        enviando={enviando}
        alCancelar={alCancelar}
        texto="Guardar"
        disabled={lineas.length === 0}
        nota={lineas.length === 0 && 'Así está ahora: elige lo otro para cambiarlo.'}
      />
    </form>
  )
}
