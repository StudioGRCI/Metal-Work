import Link from 'next/link'

import { EncabezadoPagina } from '@/components/estructura/encabezado-pagina'
import { IrALaTarjetaDelAviso } from '@/components/estructura/ir-a-la-tarjeta-del-aviso'
import { PastillaFiltro } from '@/components/estructura/pastilla-filtro'
import { ReportePorPeriodo } from '@/components/estructura/reporte-por-periodo'
import { Insignia } from '@/components/ui/etiqueta-estado'
import { AccionesDeFila, SinDatos, TD, TH, TR, Tabla, TablaCabecera } from '@/components/ui/tabla'
import { Tarjeta, TarjetaCabecera } from '@/components/ui/tarjeta'
import { personasConRxh, porSumarAlRecibo, recibosRxh, type ReciboRxh } from '@/lib/datos/rxh-personal'
import {
  EN_QUE_VA_EL_RXH,
  FRECUENCIA_RXH,
  VISTA_DEL_ESTADO,
  VISTAS_RXH,
  diferenciaConElFijo,
  enQueVaElRxh,
  nombreDeLaPersona,
  type VistaRxh,
} from '@/lib/dominio/rxh-personal'
import { horasCortas } from '@/lib/dominio/rrhh'
import { fecha, fechaHora, hoyLima, moneda } from '@/lib/format'
import { editaComoRrhh, exigirPermiso, puede } from '@/lib/sesion'

import { EnlaceArchivo } from '../../subcontratos/enlace-archivo'
import { AnularRxh, CargarRxh, DecidirRxh, ResponderRxh } from './formularios'

export const metadata = { title: 'Recibos por honorarios del personal' }

const TITULO_DE_LA_VISTA: Record<VistaRxh, string> = {
  'por-aprobar': 'Por aprobar',
  observados: 'Observados',
  'por-pagar': 'Por pagar',
  pagados: 'Pagados',
  anulados: 'Anulados',
}

/**
 * El personal de la casa que emite recibo por honorarios, con su monto fijo
 * (observaciones de Administración, pedido 14; migración 20261214200000). RR.
 * HH. carga el recibo de cada periodo, Gerencia lo aprueba u observa, y
 * Tesorería lo paga desde «Recibos por honorarios». Lo ven RR. HH. y Gerencia,
 * con los mismos permisos que la política de la tabla. Contabilidad
 * (`contabilidad.cargar_rxh`, migración 20261227700000) carga el que RR. HH.
 * dejó sin cargar y lleva solo los suyos; no abre la ficha del personal.
 */
export default async function PaginaRxhPersonal({ searchParams }: PageProps<'/rrhh/recibos-por-honorarios'>) {
  // Administración la consulta (`rrhh.ver_rxh`); el administrador ve, pero no carga ni aprueba (`exigir_permiso_del_puesto`).
  const perfil = await exigirPermiso(['rrhh.personal', 'rrhh.aprobar_rxh', 'rrhh.ver_rxh', 'contabilidad.cargar_rxh'])
  const esRrhh = editaComoRrhh(perfil, 'rrhh.personal')
  const carga = esRrhh || editaComoRrhh(perfil, 'contabilidad.cargar_rxh')
  // La hoja de personal la abre quien la puede ver (la misma lista que su página); Contabilidad no.
  const abreFicha = puede(perfil, ['rrhh.personal', 'asistencia.ver'])
  const aprueba = editaComoRrhh(perfil, 'rrhh.aprobar_rxh')
  const params = await searchParams
  const pedida = typeof params.ver === 'string' && (VISTAS_RXH as readonly string[]).includes(params.ver) ? (params.ver as VistaRxh) : null
  const hoy = hoyLima()

  const [recibos, personas, porSumar] = await Promise.all([
    recibosRxh(),
    personasConRxh(),
    // Lo que hay por sumar a su recibo además del monto fijo: se dice al cargarlo.
    carga ? porSumarAlRecibo() : Promise.resolve(null),
  ])
  const porVista = new Map<VistaRxh, ReciboRxh[]>(VISTAS_RXH.map((v) => [v, []]))
  for (const r of recibos) porVista.get(VISTA_DEL_ESTADO[enQueVaElRxh({ ...r, pagado: r.pago !== null })])?.push(r)
  // Lo que espera a quien entra va primero: Gerencia aprueba; quien lo cargó contesta lo observado (Contabilidad, solo los suyos).
  const observadosSuyos = (porVista.get('observados') ?? []).filter((r) => esRrhh || r.registrado_por === perfil.id).length
  const deOmision: VistaRxh = carga && observadosSuyos > 0 ? 'observados' : 'por-aprobar'
  const ver = pedida ?? deOmision
  const lista = porVista.get(ver) ?? []
  const activas = personas.filter((p) => p.activo)
  // El cargo de cada persona: Contabilidad no lee la ficha del personal, y le llega por la lista de quienes emiten.
  const cargoDe = new Map(personas.map((p) => [p.trabajador_id, p.cargo]))
  const porAprobar = porVista.get('por-aprobar') ?? []
  const totalPorAprobar = porAprobar.reduce((n, r) => n + r.monto_bruto, 0)

  return (
    <>
      <EncabezadoPagina
        titulo="Recibos por honorarios del personal"
        descripcion={
          porAprobar.length > 0
            ? `${porAprobar.length} por aprobar, ${moneda(totalPorAprobar)} en bruto.`
            : `${activas.length} ${activas.length === 1 ? 'persona emite' : 'personas emiten'} recibo por honorarios.`
        }
        ayuda={
          carga && !esRrhh
            ? 'La gente de la casa que cobra con recibo por honorarios. Lo carga RR. HH. cada periodo; si falta alguno, cárgalo tú con su PDF: la base no deja cargar dos veces el mismo recibo ni el mismo periodo. Gerencia lo aprueba como siempre y RR. HH. recibe el aviso de que lo cargaste. Contestas o anulas solo los que cargaste tú.'
            : carga
            ? 'La gente de la casa —de la oficina o del taller— que cobra con recibo por honorarios. Se marca en su ficha de personal, con su RUC y su monto fijo; cada periodo cargas su recibo con el PDF, Gerencia lo aprueba y Tesorería paga el neto. Lo que dice un recibo no se corrige: se anula con su motivo y se carga de nuevo.'
            : aprueba
              ? 'Los recibos por honorarios del personal que carga RR. HH. (o Contabilidad, el que RR. HH. no cargó). Cada uno espera tu aprobación antes de que Tesorería lo pague: ves si se aparta del monto fijo de la persona, su periodo y el PDF. Si algo no cuadra, obsérvalo con tu motivo y quien lo cargó te contesta.'
              : 'Los recibos por honorarios del personal de la casa: los carga RR. HH. (o Contabilidad, el que falta), los aprueba Gerencia y los paga Tesorería. Aquí ves en qué va cada uno y bajas el reporte por año, mes, semana o día.'
        }
        migas={[{ titulo: 'Recursos Humanos' }, { titulo: 'Recibos por honorarios del personal' }]}
        acciones={
          carga ? (
            <CargarRxh
              hoy={hoy}
              avisaARrhh={!esRrhh}
              personas={activas.map((p) => ({
                trabajador_id: p.trabajador_id,
                nombre: nombreDeLaPersona(p),
                cargo: p.cargo,
                monto_fijo: p.monto_fijo,
                frecuencia: p.frecuencia,
                suspension_cuarta: p.suspension_cuarta,
                ultimo_hasta: p.ultimo_hasta,
                porSumar: porSumar?.get(p.trabajador_id) ?? [],
              }))}
            />
          ) : undefined
        }
      />
      <IrALaTarjetaDelAviso siNoEsta="El recibo del aviso no está en lo que se ve aquí: cambió de estado. Míralo en las otras pestañas." />

      <div className="space-y-5">
        <PastillaFiltro
          ruta="/rrhh/recibos-por-honorarios"
          clave="ver"
          etiqueta="Qué ver"
          opciones={VISTAS_RXH.map((v) => ({
            valor: v,
            etiqueta: `${TITULO_DE_LA_VISTA[v]} (${porVista.get(v)?.length ?? 0})`,
          }))}
          params={params}
          activo={ver}
        />

        <Tarjeta className="overflow-hidden">
          {lista.length === 0 ? (
            <SinDatos
              enTabla={false}
              titulo={`No hay recibos ${TITULO_DE_LA_VISTA[ver].toLowerCase()}`}
              descripcion={
                ver === 'por-aprobar'
                  ? carga
                    ? activas.length === 0
                      ? esRrhh
                        ? 'Primero marca en la ficha de la persona que emite recibo por honorarios, con su monto fijo.'
                        : 'Nadie emite recibo por honorarios todavía: RR. HH. lo marca en la ficha de la persona.'
                      : esRrhh
                        ? 'Carga el recibo del periodo con el botón de arriba: Gerencia recibe el aviso.'
                        : 'Si a alguien le falta el recibo de un periodo, cárgalo con el botón de arriba: Gerencia y RR. HH. reciben el aviso.'
                    : aprueba
                      ? 'Cuando RR. HH. o Contabilidad carguen un recibo, te llega el aviso y aparece aquí.'
                      : 'Cuando RR. HH. o Contabilidad carguen un recibo, aparece aquí hasta que Gerencia lo decida.'
                  : 'Cuando haya alguno, aparece aquí.'
              }
            />
          ) : (
            <ul className="divide-y divide-borde">
              {lista.map((r) => (
                <FilaRxh
                  key={r.id}
                  r={r}
                  cargo={r.persona.cargo ?? cargoDe.get(r.trabajador_id) ?? null}
                  lleva={esRrhh || (carga && r.registrado_por === perfil.id)}
                  soloLosSuyos={carga && !esRrhh}
                  aprueba={aprueba}
                  abreFicha={abreFicha}
                />
              ))}
            </ul>
          )}
        </Tarjeta>

        <Tarjeta className="overflow-hidden" id="quienes-emiten">
          <TarjetaCabecera
            titulo="Quiénes emiten recibo por honorarios"
            ayuda={
              esRrhh
                ? 'Se marca, se corrige el monto fijo o se marca que ya no emite desde su hoja de personal: toca el nombre.'
                : 'Las personas que RR. HH. marcó en su ficha, con su monto fijo.'
            }
          />
          {personas.length === 0 ? (
            <SinDatos compacto titulo="Nadie marcado todavía" descripcion="RR. HH. lo marca en la hoja de la persona, en Personal." />
          ) : (
            <Tabla>
              <TablaCabecera>
                <TR>
                  <TH>Persona</TH>
                  <TH className="hidden md:table-cell">RUC</TH>
                  <TH className="text-right">Monto fijo</TH>
                  <TH className="hidden sm:table-cell">Emite</TH>
                  <TH className="hidden md:table-cell">Último periodo hasta</TH>
                </TR>
              </TablaCabecera>
              <tbody>
                {personas.map((p) => (
                  <TR key={p.trabajador_id} data-persona-rxh={p.trabajador_id}>
                    <TD>
                      {abreFicha ? (
                        <Link href={`/rrhh/personal/${p.trabajador_id}#recibo-por-honorarios`} className="font-medium text-acento hover:underline">
                          {nombreDeLaPersona(p)}
                        </Link>
                      ) : (
                        <span className="font-medium text-texto">{nombreDeLaPersona(p)}</span>
                      )}
                      {!p.activo && (
                        <>
                          {' '}
                          <Insignia tono="neutro">Ya no emite</Insignia>
                        </>
                      )}
                      <p className="text-xs text-texto-suave md:hidden">
                        <span className="tabular">RUC {p.ruc}</span>
                        <span className="sm:hidden"> · {FRECUENCIA_RXH[p.frecuencia] ?? p.frecuencia}</span>
                        <span> · {p.ultimo_hasta ? `último periodo hasta ${fecha(p.ultimo_hasta)}` : 'sin recibos'}</span>
                      </p>
                    </TD>
                    <TD className="hidden tabular md:table-cell">{p.ruc}</TD>
                    <TD className="whitespace-nowrap text-right tabular">{moneda(p.monto_fijo)}</TD>
                    <TD className="hidden sm:table-cell">{FRECUENCIA_RXH[p.frecuencia] ?? p.frecuencia}</TD>
                    <TD className="hidden md:table-cell">{p.ultimo_hasta ? fecha(p.ultimo_hasta) : 'Sin recibos'}</TD>
                  </TR>
                ))}
              </tbody>
            </Tabla>
          )}
        </Tarjeta>

        {/* Los recibos por año, mes, semana o día (pedido 14). */}
        <ReportePorPeriodo
          ruta="/rrhh/recibos-por-honorarios/reporte"
          hoy={hoy}
          que="los recibos por honorarios del personal"
          filtros={{}}
          detalle="por la fecha de emisión de cada recibo, sin los anulados"
        />
      </div>
    </>
  )
}

/** «3 h extras y S/ 90.00 que se le devuelven»: lo que quedó anotado que el monto suma además del fijo. */
function loQueLleva({ suma }: ReciboRxh): string {
  return [suma.horas > 0 && `${horasCortas(suma.horas)} extras`, suma.devuelto > 0 && `${moneda(suma.devuelto)} que se le devuelven`].filter(Boolean).join(' y ')
}

/** `lleva`: contesta y anula este recibo (RR. HH. todos; Contabilidad, los que cargó ella). */
function FilaRxh({
  r,
  cargo,
  lleva,
  soloLosSuyos,
  aprueba,
  abreFicha,
}: {
  r: ReciboRxh
  cargo: string | null
  lleva: boolean
  /** Contabilidad: lleva solo los que cargó, y la fila dice por qué otro no tiene botones. */
  soloLosSuyos: boolean
  aprueba: boolean
  abreFicha: boolean
}) {
  const enQueVa = enQueVaElRxh({ ...r, pagado: r.pago !== null })
  const estado = EN_QUE_VA_EL_RXH[enQueVa]
  const aparta = diferenciaConElFijo(r)
  const nombre = r.nombre
  const botones = [
    aprueba && enQueVa === 'POR_APROBAR' && (
      <DecidirRxh key="decidir" id={r.id} numero={r.numero} persona={nombre} bruto={r.monto_bruto} neto={r.monto_neto} fijo={r.monto_fijo} />
    ),
    lleva && enQueVa === 'OBSERVADO' && <ResponderRxh key="responder" id={r.id} numero={r.numero} persona={nombre} observacion={r.observacion} />,
    lleva && enQueVa !== 'ANULADO' && enQueVa !== 'PAGADO' && <AnularRxh key="anular" id={r.id} numero={r.numero} persona={nombre} trabajadorId={r.trabajador_id} />,
  ].filter(Boolean)
  return (
    <li id={`rxh-${r.id}`} data-fila-de={r.id} className="scroll-mt-20 space-y-2 px-4 py-3 target:bg-acento-suave" data-rxh={r.numero} data-en-que-va={enQueVa}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <p className="font-medium text-texto">
            {abreFicha ? (
              <Link href={`/rrhh/personal/${r.trabajador_id}#recibo-por-honorarios`} className="text-acento hover:underline">
                {nombre}
              </Link>
            ) : (
              nombre
            )}
            {cargo && <span className="text-sm font-normal text-texto-suave"> · {cargo}</span>}
          </p>
          <p className="text-xs text-texto-suave">
            Recibo <span className="tabular text-texto">{r.numero}</span> del {fecha(r.fecha_emision)} · periodo del {fecha(r.periodo_desde)} al{' '}
            {fecha(r.periodo_hasta)}
            {r.concepto && ` · ${r.concepto}`}
            {!r.anulado_en && loQueLleva(r) && <span data-lleva-sumado> · suma {loQueLleva(r)}</span>}
            {r.cargado_por === 'Contabilidad' && <span data-cargado-por-contabilidad> · lo cargó Contabilidad</span>}
            {/* A Contabilidad, por qué este no lleva botones: contesta y anula solo los suyos. */}
            {soloLosSuyos && !lleva && r.cargado_por === 'RR. HH.' && (enQueVa === 'OBSERVADO' || enQueVa === 'POR_APROBAR') && (
              <span data-de-rrhh> · lo cargó RR. HH.: lo lleva RR. HH.</span>
            )}
          </p>
        </div>
        <div className="sm:text-right">
          <p className="tabular text-base font-semibold text-texto">{moneda(r.monto_bruto)}</p>
          <p className="text-xs text-texto-suave">
            {aparta === 0 ? (
              'su monto fijo'
            ) : (
              <span className="text-aviso" data-se-aparta>
                {aparta > 0 ? `${moneda(aparta)} más` : `${moneda(-aparta)} menos`} que su fijo de {moneda(r.monto_fijo)}
              </span>
            )}
          </p>
          <p className="text-xs text-texto-suave">
            neto <span className="tabular">{moneda(r.monto_neto)}</span>
            {r.retencion_porcentaje > 0 ? ` (retención ${moneda(r.retencion_monto)})` : ' · sin retención'}
          </p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <Insignia tono={estado.tono}>{enQueVa === 'PAGADO' && r.pago ? `Pagado el ${fecha(r.pago.fecha_pago)}` : aprueba && enQueVa === 'POR_APROBAR' ? 'Por aprobar' : estado.etiqueta}</Insignia>
        <EnlaceArchivo enlace={r.enlace} texto="Recibo" de={`${r.numero} · ${nombre}`} />
        {r.pago && <EnlaceArchivo enlace={r.pago.enlace} texto="Voucher" de={`${r.numero} · ${nombre}`} />}
        {botones.length > 0 && <AccionesDeFila>{botones}</AccionesDeFila>}
      </div>
      {r.observacion && enQueVa !== 'ANULADO' && (
        <p className="text-xs text-texto">
          <span className="text-texto-suave">Gerencia observó:</span> {r.observacion}
        </p>
      )}
      {r.respuesta && enQueVa !== 'ANULADO' && (
        <p className="text-xs text-texto">
          <span className="text-texto-suave">Respuesta a Gerencia:</span> {r.respuesta}
        </p>
      )}
      {r.anulado_en && (
        <p className="text-xs text-texto-suave">
          Anulado el {fechaHora(r.anulado_en)}: {r.motivo_anulacion}
        </p>
      )}
      {r.pagos
        .filter((p) => p.anulado_en)
        .map((p) => (
          <p key={p.id} className="text-xs text-texto-suave">
            Pago del {fecha(p.fecha_pago)} anulado por Tesorería el {fechaHora(p.anulado_en)}: {p.motivo_anulacion}
          </p>
        ))}
    </li>
  )
}
