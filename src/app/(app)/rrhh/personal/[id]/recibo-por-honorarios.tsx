import Link from 'next/link'

import { Insignia } from '@/components/ui/etiqueta-estado'
import { AccionesDeFila, SinDatos } from '@/components/ui/tabla'
import { Tarjeta, TarjetaCabecera, TarjetaCuerpo } from '@/components/ui/tarjeta'
import type { FichaRxh, ReciboRxh } from '@/lib/datos/rxh-personal'
import { CADA_CUANTO_RXH, EN_QUE_VA_EL_RXH, FRECUENCIA_RXH, diferenciaConElFijo, enQueVaElRxh, type PorSumar } from '@/lib/dominio/rxh-personal'
import { fecha, fechaHora, moneda } from '@/lib/format'

import { CargarRxh, FichaRxhDeLaPersona } from '../../recibos-por-honorarios/formularios'

/** Cuántos recibos se muestran en la hoja: el resto está en «Recibos por honorarios del personal». */
const ULTIMOS = 6

/**
 * En la hoja de la persona: si emite recibo por honorarios, con su RUC y su
 * monto fijo, y sus últimos recibos (pedido 14; migración 20261214200000). RR.
 * HH. lo marca, lo corrige y carga el recibo desde aquí; Gerencia lo consulta.
 */
export function ReciboPorHonorariosDeLaPersona({
  trabajadorId,
  nombre,
  deTaller,
  ficha,
  recibos,
  porSumar,
  carga,
  aprueba,
  hoy,
}: {
  trabajadorId: string
  nombre: string
  deTaller: boolean
  ficha: FichaRxh | null
  recibos: ReciboRxh[]
  /** Lo que hay por sumar a su recibo además del monto fijo: se dice al cargarlo. */
  porSumar: PorSumar[]
  carga: boolean
  /** Gerencia: lo que espera su visto se le dice «Por aprobar», como en su lista. */
  aprueba: boolean
  hoy: string
}) {
  const vigentes = recibos.filter((r) => !r.anulado_en)
  const ultimoHasta = vigentes.reduce<string | null>((max, r) => (max === null || r.periodo_hasta > max ? r.periodo_hasta : max), null)
  return (
    <Tarjeta id="recibo-por-honorarios" className="scroll-mt-20 overflow-hidden" data-rxh-de-la-persona>
      <TarjetaCabecera
        titulo="Recibo por honorarios"
        descripcion={
          ficha?.activo
            ? `Emite ${CADA_CUANTO_RXH[ficha.frecuencia] ?? ''}, monto fijo ${moneda(ficha.monto_fijo)}`
            : ficha
              ? 'Ya no emite recibo por honorarios'
              : 'No emite recibo por honorarios'
        }
        ayuda="Para quien cobra con recibo por honorarios, en la oficina o en el taller: RR. HH. lo marca aquí con su RUC y su monto fijo, carga el recibo de cada periodo, Gerencia lo aprueba y Tesorería paga el neto."
        acciones={
          carga ? (
            <AccionesDeFila>
              {ficha?.activo && (
                <CargarRxh
                  hoy={hoy}
                  elegida={trabajadorId}
                  personas={[
                    {
                      trabajador_id: trabajadorId,
                      nombre,
                      cargo: null,
                      monto_fijo: ficha.monto_fijo,
                      frecuencia: ficha.frecuencia,
                      suspension_cuarta: ficha.suspension_cuarta,
                      ultimo_hasta: ultimoHasta,
                      porSumar,
                    },
                  ]}
                />
              )}
              <FichaRxhDeLaPersona
                trabajadorId={trabajadorId}
                nombre={nombre}
                deTaller={deTaller}
                ficha={
                  ficha && {
                    ruc: ficha.ruc,
                    monto_fijo: ficha.monto_fijo,
                    frecuencia: ficha.frecuencia,
                    suspension_cuarta: ficha.suspension_cuarta,
                    activo: ficha.activo,
                  }
                }
              />
            </AccionesDeFila>
          ) : undefined
        }
      />
      {ficha && (
        <TarjetaCuerpo className="space-y-4">
          <dl className="grid gap-x-4 gap-y-3 text-sm sm:grid-cols-4">
            <div className="space-y-1">
              <dt className="text-xs text-texto-suave">RUC</dt>
              <dd className="tabular text-texto">{ficha.ruc}</dd>
            </div>
            <div className="space-y-1">
              <dt className="text-xs text-texto-suave">Monto fijo (bruto)</dt>
              <dd className="tabular text-texto">{moneda(ficha.monto_fijo)}</dd>
            </div>
            <div className="space-y-1">
              <dt className="text-xs text-texto-suave">Cada cuánto</dt>
              <dd className="text-texto">{FRECUENCIA_RXH[ficha.frecuencia] ?? ficha.frecuencia}</dd>
            </div>
            <div className="space-y-1">
              <dt className="text-xs text-texto-suave">Retención</dt>
              <dd className="text-texto">{ficha.suspension_cuarta ? 'Sin retención: tiene suspensión de cuarta' : 'Con retención del 8 %'}</dd>
            </div>
          </dl>
          {recibos.length === 0 ? (
            <SinDatos
              compacto
              titulo="Sin recibos cargados"
              descripcion={carga ? 'Carga el del periodo con «Cargar recibo».' : 'Cuando RR. HH. cargue uno, aparece aquí.'}
            />
          ) : (
            <ul className="divide-y divide-borde rounded-lg border border-borde">
              {recibos.slice(0, ULTIMOS).map((r) => {
                const enQueVa = enQueVaElRxh({ ...r, pagado: r.pago !== null })
                const aparta = diferenciaConElFijo(r)
                return (
                  <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm" data-rxh={r.numero}>
                    <span className={r.anulado_en ? 'text-texto-suave line-through' : 'text-texto'}>
                      <span className="tabular">{r.numero}</span> · del {fecha(r.periodo_desde)} al {fecha(r.periodo_hasta)}
                    </span>
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="tabular text-texto">{moneda(r.monto_bruto)}</span>
                      {aparta !== 0 && !r.anulado_en && (
                        <span className="text-xs text-aviso">{aparta > 0 ? `+${moneda(aparta)}` : `−${moneda(-aparta)}`} del fijo</span>
                      )}
                      <Insignia tono={EN_QUE_VA_EL_RXH[enQueVa].tono}>
                        {enQueVa === 'PAGADO' && r.pago ? `Pagado el ${fecha(r.pago.fecha_pago)}` : aprueba && enQueVa === 'POR_APROBAR' ? 'Por aprobar' : EN_QUE_VA_EL_RXH[enQueVa].etiqueta}
                      </Insignia>
                    </span>
                    {r.anulado_en && (
                      <span className="basis-full text-xs text-texto-suave">
                        Anulado el {fechaHora(r.anulado_en)}: {r.motivo_anulacion}
                      </span>
                    )}
                  </li>
                )
              })}
            </ul>
          )}
          <Link href="/rrhh/recibos-por-honorarios" className="inline-flex min-h-11 items-center text-sm font-medium text-acento hover:underline">
            Ver todos los recibos por honorarios del personal
          </Link>
        </TarjetaCuerpo>
      )}
    </Tarjeta>
  )
}
