import { FileText, Paperclip } from 'lucide-react'

import { Insignia } from '@/components/ui/etiqueta-estado'
import { Indicador } from '@/components/ui/indicador'
import { Progreso } from '@/components/ui/progreso'
import { SinDatos, TD, TH, TR, Tabla, TablaCabecera } from '@/components/ui/tabla'
import { Tarjeta, TarjetaCabecera, TarjetaCuerpo } from '@/components/ui/tarjeta'
import type { EvidenciaDelInforme, InformeCompleto, RenglonDelInforme } from '@/lib/datos/informes'
import { atrasoEnPalabras, CUMPLIMIENTO } from '@/lib/dominio/informes'
import { metaEnPalabras, valorConUnidad } from '@/lib/dominio/objetivos-texto'
import { fecha, porcentajeCorto } from '@/lib/format'

/** El tamaño del archivo, para la lista de evidencia: «820 KB», «3.4 MB». */
export function tamanoDelArchivo(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  return `${(bytes / 1024 / 1024).toLocaleString('es-PE', { maximumFractionDigits: 1 })} MB`
}

/** La meta de un objetivo como se lee, o una raya si le falta algo. */
export const metaDe = (r: RenglonDelInforme) => (r.meta !== null && r.unidad && r.sentido ? metaEnPalabras(r.meta, r.unidad, r.sentido) : '—')

/** La evidencia del informe, con su enlace para abrirla. La quitada no se lista. */
export function ListaDeEvidencia({ evidencia, acciones }: { evidencia: EvidenciaDelInforme[]; acciones?: (e: EvidenciaDelInforme) => React.ReactNode }) {
  const vigente = evidencia.filter((e) => !e.retirado_en)
  if (vigente.length === 0) return null
  return (
    <ul className="divide-y divide-borde">
      {vigente.map((e) => (
        <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0">
          <div className="flex min-w-0 items-start gap-2">
            <FileText aria-hidden className="mt-0.5 size-4 shrink-0 text-texto-suave" />
            <div className="min-w-0">
              <p className="text-sm text-pretty text-texto">{e.descripcion}</p>
              <p className="truncate text-xs text-texto-suave">
                {e.archivo_nombre ?? 'Archivo'} · {tamanoDelArchivo(e.archivo_tamano)}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <a
              href={`/informe-mensual/evidencia/${e.id}`}
              target="_blank"
              rel="noopener"
              className="inline-flex min-h-11 items-center text-sm font-medium text-acento hover:underline sm:min-h-0"
              aria-label={`Ver: ${e.descripcion}`}
              data-visor-detalle={e.archivo_nombre ?? undefined}
              data-visor-archivo={e.archivo_nombre ?? undefined}
            >
              Ver
            </a>
            {acciones?.(e)}
          </div>
        </li>
      ))}
    </ul>
  )
}

/**
 * El informe tal como se envió: lo que decía cada renglón al enviarse, lo que
 * el jefe anotó y el logro que calculó la base. Lo ven el jefe y, en su
 * pantalla, RR. HH. y Gerencia.
 */
export function VistaDelInforme({ informe: i }: { informe: InformeCompleto }) {
  const objetivos = i.renglones.filter((r) => r.tipo === 'OBJETIVO')
  const funciones = i.renglones.filter((r) => r.tipo === 'FUNCION')
  const cumplidas = funciones.filter((r) => r.cumplimiento === 'CUMPLIDA').length

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Indicador
          titulo="Logro del área"
          valor={i.logro_pct === null ? '—' : porcentajeCorto(i.logro_pct)}
          tono={i.logro_pct === null ? 'neutro' : i.logro_pct >= 90 ? 'exito' : i.logro_pct >= 70 ? 'aviso' : 'peligro'}
          pie="Objetivos ponderados por su peso"
        />
        <Indicador titulo="Objetivos" valor={objetivos.length} pie={objetivos.length === 1 ? 'objetivo medido' : 'objetivos medidos'} />
        <Indicador titulo="Funciones cumplidas" valor={`${cumplidas} de ${funciones.length}`} pie="Las demás, con su comentario" />
        <Indicador
          titulo="Envío"
          valor={fecha(i.enviado_en)}
          tono={i.dias_de_atraso ? 'peligro' : 'neutro'}
          pie={`${atrasoEnPalabras(i.dias_de_atraso)}${i.enviado_por_puesto ? ` · lo envió ${i.enviado_por_puesto}` : ''}`}
        />
      </div>

      <Tarjeta className="overflow-hidden">
        <TarjetaCabecera titulo="Objetivos" descripcion="El resultado del mes contra su meta. El logro de cada uno llega hasta 100 %." />
        <Tabla apilada>
          <TablaCabecera>
            <tr>
              <TH className="md:w-2/5">Objetivo</TH>
              <TH>Meta</TH>
              <TH className="md:text-right">Resultado</TH>
              <TH className="md:w-48">Logro</TH>
              <TH className="md:text-right">Peso</TH>
            </tr>
          </TablaCabecera>
          <tbody>
            {objetivos.length === 0 ? (
              <SinDatos colSpan={5} titulo="Sin objetivos" />
            ) : (
              objetivos.map((r) => (
                <TR key={r.objetivo_id}>
                  <TD>
                    <p className="font-medium text-pretty text-texto">{r.descripcion}</p>
                    {r.indicador && <p className="mt-0.5 text-xs text-pretty text-texto-suave">Se mide: {r.indicador}</p>}
                    {r.comentario && <p className="mt-1 text-xs text-pretty text-texto">Comentario: {r.comentario}</p>}
                  </TD>
                  <TD data-rotulo="Meta" className="whitespace-nowrap">
                    {metaDe(r)}
                  </TD>
                  <TD data-rotulo="Resultado" className="tabular md:text-right">
                    {r.resultado !== null && r.unidad ? valorConUnidad(r.resultado, r.unidad) : '—'}
                  </TD>
                  <TD data-rotulo="Logro">
                    {/* La cifra con sus decimales, la misma que vio el jefe al anotar: la barra sola la redondea. */}
                    <div className="flex items-center gap-2">
                      <Progreso valor={r.logro_pct} alto="sm" etiqueta={`Logro de ${r.descripcion}`} className="flex-1" />
                      <span className="tabular w-14 text-right text-xs text-texto-suave">{r.logro_pct === null ? '—' : porcentajeCorto(r.logro_pct)}</span>
                    </div>
                  </TD>
                  <TD data-rotulo="Peso" className="tabular md:text-right">
                    {porcentajeCorto(r.peso ?? 0)}
                  </TD>
                </TR>
              ))
            )}
          </tbody>
        </Tabla>
      </Tarjeta>

      <Tarjeta>
        <TarjetaCabecera titulo="Funciones del MOF" descripcion={`${cumplidas} de ${funciones.length} cumplidas.`} />
        <TarjetaCuerpo>
          {funciones.length === 0 ? (
            <SinDatos enTabla={false} titulo="Sin funciones" />
          ) : (
            <ol className="divide-y divide-borde">
              {funciones.map((r, n) => (
                <li key={r.objetivo_id} className="flex flex-wrap items-start justify-between gap-2 py-3 first:pt-0 last:pb-0">
                  <div className="min-w-0 flex-1 basis-64">
                    <p className="text-sm text-pretty text-texto">
                      <span className="tabular text-texto-suave">{n + 1}. </span>
                      {r.descripcion}
                    </p>
                    {r.comentario && <p className="mt-1 text-xs text-pretty text-texto-suave">{r.comentario}</p>}
                  </div>
                  {r.cumplimiento && <Insignia tono={CUMPLIMIENTO[r.cumplimiento].tono}>{CUMPLIMIENTO[r.cumplimiento].etiqueta}</Insignia>}
                </li>
              ))}
            </ol>
          )}
        </TarjetaCuerpo>
      </Tarjeta>

      <div className="grid gap-5 md:grid-cols-2">
        <Tarjeta>
          <TarjetaCabecera titulo="Dificultades del mes" />
          <TarjetaCuerpo>
            <p className="text-sm whitespace-pre-line text-pretty text-texto">{i.dificultades ?? 'Sin dificultades anotadas.'}</p>
          </TarjetaCuerpo>
        </Tarjeta>
        <Tarjeta>
          <TarjetaCabecera titulo="Plan para el mes siguiente" />
          <TarjetaCuerpo>
            <p className="text-sm whitespace-pre-line text-pretty text-texto">{i.plan_siguiente ?? '—'}</p>
          </TarjetaCuerpo>
        </Tarjeta>
      </div>

      <Tarjeta>
        <TarjetaCabecera
          titulo={
            <span className="inline-flex items-center gap-1.5">
              <Paperclip aria-hidden className="size-4 text-texto-suave" />
              Evidencia
            </span>
          }
        />
        <TarjetaCuerpo>
          {i.evidencia.some((e) => !e.retirado_en) ? (
            <ListaDeEvidencia evidencia={i.evidencia} />
          ) : (
            <SinDatos compacto titulo="Sin evidencia" descripcion="Se envió sin archivos adjuntos." />
          )}
        </TarjetaCuerpo>
      </Tarjeta>
    </div>
  )
}
