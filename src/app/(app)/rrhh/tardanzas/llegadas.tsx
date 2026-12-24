'use client'

import { ClipboardCheck } from 'lucide-react'
import Link from 'next/link'
import { useState } from 'react'

import { AvisoEnfocado } from '@/components/ui/aviso-enfocado'
import { Boton } from '@/components/ui/boton'
import { AreaTexto, Campo } from '@/components/ui/campos'
import { Insignia } from '@/components/ui/etiqueta-estado'
import { PieDeVentana } from '@/components/ui/pie-de-ventana'
import { Pliegue } from '@/components/ui/seccion-desplegable'
import { SinDatos } from '@/components/ui/tabla'
import { Tarjeta, TarjetaCabecera, TarjetaCuerpo } from '@/components/ui/tarjeta'
import { Ventana } from '@/components/ui/ventana'
import type { LlegadaTarde } from '@/lib/datos/rrhh'
import { horaCorta, horasCortas, minutosLargos } from '@/lib/dominio/rrhh'
import { deLaFila, useEnvio } from '@/lib/envio'
import { fecha } from '@/lib/format'

import { justificarTardanza } from './acciones'

/** Una llegada tarde con el permiso que la persona tenía ese día, si lo tenía. */
export type LlegadaConPermiso = LlegadaTarde & { permisos: { horas: number; motivo: string }[] }

/** Las que se ven sin abrir nada; las demás, en un pliegue. */
const A_LA_VISTA = 10

/**
 * Cada llegada tarde del mes, una por una (punto 07 de la supervisión del
 * 23/12/2026). Primero las que tenían permiso ese día: la marca las contó como
 * tardanza y Recursos Humanos las justifica con su motivo. La marca queda con su
 * hora; deja de contar para el descuento. Las justificadas se ven aparte, con
 * quién y por qué.
 */
export function LlegadasDelMes({ llegadas, mes, justifica }: { llegadas: LlegadaConPermiso[]; mes: string; justifica: boolean }) {
  const [elegida, setElegida] = useState<LlegadaConPermiso | null>(null)
  const [aviso, setAviso] = useState<{ vez: number; texto: string } | null>(null)
  // El envío vive aquí y no en la ventana, que desmonta lo suyo al cerrarse. Corrige la lista: espera a la pantalla al día.
  const { alEnviar, enviando, error } = useEnvio(
    justificarTardanza,
    () => {
      // De quién y de qué día: desde «Ver las otras», el aviso queda arriba y la fila ya cambió de lista.
      const de = elegida
      setElegida(null)
      setAviso((a) => ({
        vez: (a?.vez ?? 0) + 1,
        texto: de
          ? `La tardanza de ${de.nombre} del ${fecha(de.fecha)} quedó justificada: la marca queda y ya no cuenta para el descuento.`
          : 'Tardanza justificada: la marca queda y ya no cuenta para el descuento.',
      }))
    },
    { corrige: true, ...(elegida ? deLaFila(elegida.id, `la justificación de la tardanza de ${elegida.nombre} del ${fecha(elegida.fecha)}`) : {}) },
  )

  const cuentan = llegadas.filter((l) => !l.justificada)
  const conPermiso = cuentan.filter((l) => l.permisos.length > 0)
  const enOrden = [...conPermiso, ...cuentan.filter((l) => l.permisos.length === 0)]
  const visibles = Math.max(A_LA_VISTA, conPermiso.length)
  const justificadas = llegadas.filter((l) => l.justificada)

  const abrir = (l: LlegadaConPermiso) => {
    setAviso(null)
    setElegida(l)
  }
  const lista = (filas: LlegadaConPermiso[]) => (
    <ul className="divide-y divide-borde">
      {filas.map((l) => (
        <Llegada key={l.id} llegada={l} mes={mes} alJustificar={justifica && !l.justificada ? () => abrir(l) : undefined} />
      ))}
    </ul>
  )

  return (
    <Tarjeta id="cada-tardanza" className="scroll-mt-20 overflow-hidden" data-cada-tardanza>
      <TarjetaCabecera
        titulo="Cada llegada tarde"
        descripcion={
          llegadas.length === 0
            ? undefined
            : [
                `${cuentan.length} ${cuentan.length === 1 ? 'cuenta' : 'cuentan'} como tardanza`,
                conPermiso.length > 0 && `${conPermiso.length} con permiso ese día`,
                justificadas.length > 0 && `${justificadas.length} ${justificadas.length === 1 ? 'justificada' : 'justificadas'}`,
              ]
                .filter(Boolean)
                .join(' · ')
        }
        ayuda="La marca de portería cuenta la tardanza sola, aunque la persona tuviera permiso. Recursos Humanos la justifica con su motivo: la hora queda como se marcó, deja de contar para el descuento y, si ya se le había restado, su próximo pago lo devuelve. A quien ahora cobra con recibo por honorarios se le suma a su recibo: el cuadro de arriba dice cuánto."
      />
      {aviso && (
        <AvisoEnfocado key={aviso.vez} className="border-b border-borde px-4 py-3">
          {aviso.texto}
        </AvisoEnfocado>
      )}
      {llegadas.length === 0 ? (
        <TarjetaCuerpo>
          <SinDatos compacto titulo="Nadie llegó tarde este mes" />
        </TarjetaCuerpo>
      ) : (
        <>
          {enOrden.length === 0 ? (
            <p className="px-4 py-3 text-sm text-texto-suave">Ninguna cuenta para el descuento: están todas justificadas.</p>
          ) : (
            lista(enOrden.slice(0, visibles))
          )}
          {enOrden.length > visibles && (
            <Pliegue className="border-t border-borde px-4" titulo={`Ver las otras ${enOrden.length - visibles}`} data-las-otras="">
              <div className="-mx-4 border-t border-borde">{lista(enOrden.slice(visibles))}</div>
            </Pliegue>
          )}
          {justificadas.length > 0 && (
            <Pliegue className="border-t border-borde px-4" titulo={`Justificadas (${justificadas.length})`} data-justificadas="">
              <div className="-mx-4 border-t border-borde">{lista(justificadas)}</div>
            </Pliegue>
          )}
        </>
      )}

      <Ventana
        abierta={elegida !== null}
        alCerrar={() => setElegida(null)}
        titulo="Justificar la tardanza"
        descripcion={elegida ? `${elegida.nombre}. El ${fecha(elegida.fecha)} marcó a las ${horaCorta(elegida.hora)}, ${minutosLargos(elegida.minutos)} tarde.` : undefined}
        ancho="sm"
      >
        {elegida && (
          <form key={elegida.id} onSubmit={alEnviar} className="space-y-4" data-justificar-tardanza>
            <input type="hidden" name="marca_id" value={elegida.id} />
            {elegida.permisos.length > 0 && (
              <p className="text-sm text-texto-suave" data-confirma-el-permiso>
                Tenía permiso ese día: confirma que era para entrar más tarde, no para salir antes. El motivo viene de ese permiso y lo puedes cambiar.
              </p>
            )}
            <Campo etiqueta="Por qué se justifica" htmlFor="tardanza-motivo" requerido ayuda="Queda escrito en su hoja y no se cambia después.">
              <AreaTexto
                id="tardanza-motivo"
                name="motivo"
                required
                minLength={10}
                maxLength={500}
                rows={3}
                disabled={enviando}
                defaultValue={elegida.permisos.map((p) => `Tenía permiso ese día (${horasCortas(p.horas)}): ${p.motivo}`).join(' ').slice(0, 500)}
                placeholder="Por ejemplo: el ómnibus de la empresa llegó tarde."
              />
            </Campo>
            <PieDeVentana error={error} enviando={enviando} alCancelar={() => setElegida(null)} texto="Justificar" />
          </form>
        )}
      </Ventana>
    </Tarjeta>
  )
}

function Llegada({ llegada: l, mes, alJustificar }: { llegada: LlegadaConPermiso; mes: string; alJustificar?: () => void }) {
  return (
    <li className="flex items-start justify-between gap-3 px-4 py-3" data-llegada={l.id}>
      <div className="min-w-0 space-y-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <Link
            href={`/rrhh/personal/${l.trabajador_id}?mes=${mes}`}
            className="inline-flex min-h-11 items-center text-sm font-medium text-acento underline-offset-2 hover:underline sm:min-h-0"
          >
            {l.nombre}
          </Link>
          {l.justificada ? <Insignia tono="exito">Justificada</Insignia> : l.permisos.length > 0 && <Insignia tono="aviso">Con permiso ese día</Insignia>}
        </div>
        <p className="text-xs text-texto-suave">
          <span className="tabular">{fecha(l.fecha)}</span> · marcó a las <span className="tabular text-texto">{horaCorta(l.hora)}</span>,{' '}
          <span className="tabular text-texto">{minutosLargos(l.minutos)}</span> tarde
        </p>
        {l.permisos.map((p, i) => (
          <p key={i} className="text-xs text-texto-suave" data-permiso-del-dia>
            Permiso de <span className="tabular text-texto">{horasCortas(p.horas)}</span>: {p.motivo}
          </p>
        ))}
        {l.justificada && (
          <p className="text-xs text-texto-suave">
            Justificó {l.justificada.por ?? 'Recursos Humanos'} el <span className="tabular">{fecha(l.justificada.en)}</span>: {l.justificada.motivo}
          </p>
        )}
      </div>
      {alJustificar && (
        <Boton type="button" variante="contorno" tamano="sm" onClick={alJustificar} aria-label={`Justificar la tardanza de ${l.nombre} del ${fecha(l.fecha)}`} data-justificar={l.id}>
          <ClipboardCheck aria-hidden className="size-4" />
          Justificar
        </Boton>
      )}
    </li>
  )
}
