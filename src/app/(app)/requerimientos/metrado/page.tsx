import Link from 'next/link'
import { Fragment } from 'react'

import { BuscadorSimple } from '@/components/estructura/buscador-simple'
import { EncabezadoPagina } from '@/components/estructura/encabezado-pagina'
import { IrALaTarjetaDelAviso } from '@/components/estructura/ir-a-la-tarjeta-del-aviso'
import { DiasEnEspera } from '@/components/ui/dias-en-espera'
import { Insignia } from '@/components/ui/etiqueta-estado'
import { ListaQueSeDecide, MientrasEspera } from '@/components/ui/lista-que-se-decide'
import { Recorrido } from '@/components/ui/recorrido'
import { SinDatos } from '@/components/ui/tabla'
import { Tarjeta } from '@/components/ui/tarjeta'
import { metradoDeRequerimientos, requerimientosPorAutorizar, requerimientosRecienAnulados, type MetradoDelInsumo } from '@/lib/datos/metrado-rq'
import { recorridoDeRequerimientos, type Recorridos } from '@/lib/datos/recorrido'
import { cargarRequerimientos, type RequerimientoListado } from '@/lib/datos/requerimientos'
import { coincide, palabrasDeBusqueda } from '@/lib/dominio/busqueda'
import { enlaceDisenoCodigo, enlaceSeguimientoCodigo } from '@/lib/dominio/diseno-codigos'
import { cuentaDelMetrado, ESTADO_METRADO, listaDeItems, textoDeDecisiones } from '@/lib/dominio/metrado-rq'
import { describirRecorridoDelRequerimiento, type PasoDelRecorrido } from '@/lib/dominio/recorrido'
import { cantidad, fecha, fechaHora } from '@/lib/format'
import { exigirPermiso, puede } from '@/lib/sesion'

import { TarjetaDelRq, VistoDelRequerimiento, type InsumoPorAutorizar } from './visto'

export const metadata = { title: 'Insumos por autorizar' }

/**
 * La bandeja de quien da el visto a lo que se pasa del metrado (Almacén,
 * 20/11/2026: «un requerimiento no se aprueba sin sustento técnico»). El visto
 * lo da Requerimientos desde la migración 20261203400000 (observación de
 * Diseño, 2026-12-02: «le corresponde a Requerimientos asumir la
 * responsabilidad de la cantidad de material que solicita»); hasta entonces lo
 * daba Diseño, que ahora la consulta. Arriba lo que espera su visto, con el
 * sustento de quien pidió; abajo lo que todavía espera ese sustento, por si el
 * metrado del código está incompleto y basta con cargarlo. Al final, lo que ya
 * autorizó y sigue abierto, con su recorrido: por dónde va después del visto
 * (plan 6, entrega 6.2).
 *
 * Gerencia y Diseño la consultan sin autorizar (`requerimientos.ver_metrado`,
 * migraciones 20261126310000 y 20261203400000): los mismos insumos con su
 * sustento, sin casillas ni botones. Diseño, que carga el metrado, llega desde
 * aquí a ampliarlo.
 */
export default async function PaginaPorAutorizar({ searchParams }: PageProps<'/requerimientos/metrado'>) {
  const perfil = await exigirPermiso(['requerimientos.autorizar_metrado', 'requerimientos.ver_metrado'])
  const autoriza = puede(perfil, 'requerimientos.autorizar_metrado')
  // Por código interno (o por RQ, área o insumo): con varios RQ la bandeja se hacía larga en el teléfono.
  const params = await searchParams
  const q = typeof params.codigo === 'string' ? params.codigo.trim().slice(0, 80) : ''
  const palabras = palabrasDeBusqueda(q)
  const cargaMetrado = puede(perfil, 'diseno.codigos')
  // Quien no lo carga (Gerencia) ve el metrado en Seguimiento por código, sin ampliarlo.
  const veMetrado = puede(perfil, 'codigos_internos.seguimiento')
  // Los 300 abiertos más recientes, y además los que esperan el visto aunque sean
  // más antiguos: el globo los cuenta todos, y la bandeja no puede dejar uno fuera.
  const [recientes, esperan, anulados] = await Promise.all([
    cargarRequerimientos({ soloAbiertos: true }),
    requerimientosPorAutorizar(),
    autoriza ? requerimientosRecienAnulados() : [],
  ])
  const faltan = esperan.filter((id) => !recientes.some((r) => r.id === id))
  // Los ids ya se saben: el metrado se lee a la vez que los que faltan.
  const [extra, metrado] = await Promise.all([
    faltan.length > 0 ? cargarRequerimientos({ ids: faltan }) : Promise.resolve([]),
    metradoDeRequerimientos([...recientes.map((r) => r.id), ...faltan]),
  ])
  const abiertos = [...recientes, ...extra]
  abiertos.sort((a, b) => b.creado_en.localeCompare(a.creado_en))
  const de = (r: RequerimientoListado, estados: MetradoDelInsumo['estado'][]) =>
    r.lineas.filter((l) => estados.includes(metrado.get(l.id)?.estado ?? 'NO_APLICA'))
  const busca = (r: RequerimientoListado) =>
    palabras.length === 0 || coincide(palabras, [r.codigo_interno, r.numero, r.area, ...r.lineas.map((l) => l.descripcion)])
  const porAutorizar = abiertos.filter((r) => de(r, ['POR_AUTORIZAR']).length > 0 && busca(r))
  const sinSustento = abiertos.filter(
    (r) => de(r, ['POR_AUTORIZAR']).length === 0 && de(r, ['SIN_SUSTENTO', 'RECHAZADO']).length > 0 && busca(r),
  )
  // Lo ya autorizado que sigue abierto: el visto más reciente arriba,
  // hasta veinte. Se mira el visto, no el estado de hoy: si después se amplió el
  // metrado, el insumo pasa a «en el metrado» y el visto sigue dado. Lo que no se
  // autorizó vuelve a quien pidió y ya sale arriba.
  const autorizadas = (r: RequerimientoListado) => r.lineas.filter((l) => metrado.get(l.id)?.decision === 'AUTORIZADO')
  const ultimoVisto = (r: RequerimientoListado) =>
    autorizadas(r).reduce((max, l) => {
      const en = metrado.get(l.id)?.decidido_en ?? ''
      return en > max ? en : max
    }, '')
  const todosLosAutorizados = abiertos
    .filter((r) => autorizadas(r).length > 0 && de(r, ['POR_AUTORIZAR', 'SIN_SUSTENTO', 'RECHAZADO']).length === 0 && busca(r))
    .sort((a, b) => ultimoVisto(b).localeCompare(ultimoVisto(a)))
  const autorizados = todosLosAutorizados.slice(0, AUTORIZADOS_A_LA_VISTA)

  // Quién pidió cada RQ, quién lo tiene ahora y desde cuándo, con los días que
  // cuenta la base (fecha de Lima). Sin eso la bandeja sigue: sin días ni recorrido.
  const recorridos: Recorridos | null = await recorridoDeRequerimientos(
    [...porAutorizar, ...sinSustento, ...autorizados].map((r) => r.id),
  ).catch((e: unknown) => {
    console.error('Insumos por autorizar: no se pudo leer el recorrido de los requerimientos.', e)
    return null
  })
  const paso = (r: RequerimientoListado, cual: (p: PasoDelRecorrido) => boolean) => recorridos?.get(r.id)?.find(cual)
  const ahora = (r: RequerimientoListado) => paso(r, (p) => p.situacion === 'AHORA')
  const pidio = (r: RequerimientoListado) => paso(r, (p) => p.paso === 'REGISTRO' && p.situacion === 'HECHO')?.puesto ?? null
  /** El puesto de quien sustentó a esa hora (del recorrido), nunca su nombre. */
  const sustento = (r: RequerimientoListado, en: string | null) =>
    en
      ? (recorridos?.get(r.id) ?? []).filter((p) => p.paso === 'SUSTENTO' && p.situacion === 'HECHO' && p.en && p.en <= en).at(-1)?.puesto ?? null
      : null
  // El que más espera arriba. Lo que espera tu visto, desde el sustento más
  // reciente de lo que espera tu visto, que es desde donde la base cuenta sus
  // días (si otro insumo del RQ espera sustento, el recorrido dice que lo tiene
  // quien pidió); lo demás, desde que lo tiene quien lo tiene. Sin el
  // recorrido, desde que se registró. Solo se comparan fechas.
  const desdeElSustento = (r: RequerimientoListado) =>
    de(r, ['POR_AUTORIZAR'])
      .map((l) => metrado.get(l.id)?.sustentado_en ?? r.creado_en)
      .sort()
      .at(-1) ?? r.creado_en
  const desde = (r: RequerimientoListado) => ahora(r)?.en ?? r.creado_en
  porAutorizar.sort((a, b) => desdeElSustento(a).localeCompare(desdeElSustento(b)))
  sinSustento.sort((a, b) => desde(a).localeCompare(desde(b)))
  // Lo que ya se decidió de cada RQ, para que la tarjeta diga cómo quedó (`ListaQueSeDecide`).
  // La decisión que dejó de valer (subió la cantidad después del visto) no cuenta: pide otro sustento.
  const decisiones = (r: RequerimientoListado) =>
    textoDeDecisiones(
      r.lineas.flatMap((l) => {
        const m = metrado.get(l.id)
        if (!m?.decision || m.estado === 'SIN_SUSTENTO' || m.estado === 'POR_AUTORIZAR') return []
        return [[l.item, { decision: m.decision, sustentado: m.sustentado_en ?? '' }] as const]
      }),
    )
  const hayAlgo = porAutorizar.length + sinSustento.length + autorizados.length > 0

  const filas = porAutorizar.map((r) => {
    const insumos = de(r, ['POR_AUTORIZAR']).map((l): InsumoPorAutorizar => {
      const m = metrado.get(l.id)!
      return {
        item: l.item,
        sustentado: m.sustentado_en ?? '',
        pedido: `${cantidad(l.cantidad)} ${l.unidad} ${l.descripcion}`,
        cuenta: cuentaDelMetrado(m, l.unidad),
        sustento: m.sustento,
        // Por su puesto, como «Pidió»: nunca el nombre de la persona (decisión del 2026-11-25).
        firma: [sustento(r, m.sustentado_en), m.sustentado_en ? fechaHora(m.sustentado_en) : null].filter(Boolean).join(', ') || null,
      }
    })
    return {
      id: r.id,
      pedido: insumos.map((i) => `${i.item}@${i.sustentado}`).join(' '),
      muestra: insumos.map((i) => `${i.pedido}|${i.cuenta}`).join('\n'),
      nodo: (
        <TarjetaDelRq id={r.id} numero={r.numero}>
          {/* Si el recorrido dice que lo tiene otro (un insumo espera sustento), se dice quién. */}
          <CabeceraDelRq
            rq={r}
            cargaMetrado={cargaMetrado}
            veMetrado={veMetrado}
            pidio={pidio(r)}
            espera={ahora(r)}
            verQuien={!autoriza || ahora(r)?.paso !== 'VISTO_DISENO'}
          />
          <OtrosQueFrenan rq={r} items={de(r, ['SIN_SUSTENTO', 'RECHAZADO']).map((l) => l.item)} />
          {autoriza ? (
            <VistoDelRequerimiento id={r.id} numero={r.numero} insumos={insumos} decisiones={decisiones(r)} />
          ) : (
            <InsumosEnConsulta insumos={insumos} />
          )}
        </TarjetaDelRq>
      ),
    }
  })
  const vacia = (
    <Tarjeta>
      {q ? (
        <SinDatos
          enTabla={false}
          // «Nada más»: lo que se acaba de decidir sigue arriba, y sí coincide.
          titulo={autoriza ? `Nada más espera tu visto con «${q}»` : 'Nada de lo que espera el visto de Requerimientos coincide'}
          descripcion={
            autoriza
              ? 'Prueba con otro código o borra la búsqueda.'
              : `Ningún requerimiento por autorizar coincide con «${q}». Prueba con otro código o borra la búsqueda.`
          }
        />
      ) : (
        <SinDatos
          enTabla={false}
          titulo={autoriza ? 'Nada espera tu visto' : 'Nada espera el visto de Requerimientos'}
          descripcion={
            autoriza
              ? 'Cuando un requerimiento pida más de lo que dice el metrado y quien lo pidió escriba por qué, aparece aquí y te llega el aviso.'
              : 'Cuando un requerimiento pida más de lo que dice el metrado y quien lo pidió escriba por qué, aparece aquí hasta que Requerimientos lo autorice o no.'
          }
        />
      )}
    </Tarjeta>
  )

  return (
    <>
      <EncabezadoPagina
        titulo="Insumos por autorizar"
        descripcion="Lo que un requerimiento pide de más sobre el metrado de su código, con el sustento de quien lo pidió."
        ayuda={
          autoriza
            ? 'Cada insumo de materia prima o accesorio de un requerimiento de unidad se compara con el metrado que Diseño cargó para su código, descontando lo que ya pidieron los requerimientos anteriores. Si se pasa, o no está en el metrado, quien lo registró escribe por qué y tú lo autorizas o no: respondes por la cantidad que se pide. Mientras tanto Almacén no revisa ese requerimiento ni Logística lo compra. Si el metrado está incompleto, pídele a Diseño que lo amplíe: lo que entra en el metrado ya no pide tu visto.'
            : cargaMetrado
              ? 'Cada insumo de materia prima o accesorio de un requerimiento de unidad se compara con el metrado que cargaste para su código, descontando lo que ya pidieron los requerimientos anteriores. Si se pasa, o no está en el metrado, quien lo registró escribe por qué y Requerimientos lo autoriza o no. Tú lo consultas: si el metrado estaba incompleto, amplíalo en Gestión de materiales y lo que entra ya no pide visto.'
              : 'Cada insumo de materia prima o accesorio de un requerimiento de unidad se compara con el metrado que Diseño cargó para su código, descontando lo que ya pidieron los requerimientos anteriores. Si se pasa, o no está en el metrado, quien lo registró escribe por qué y Requerimientos lo autoriza o no. Mientras tanto Almacén no revisa ese requerimiento ni Logística lo compra.'
        }
        migas={[{ titulo: 'Requerimientos', ruta: '/requerimientos' }, { titulo: 'Por autorizar' }]}
      />
      <IrALaTarjetaDelAviso siNoEsta="El pedido del aviso ya no espera tu visto bueno: ya se decidió o el pedido cambió." />

      {/* 20 px entre los bloques (la escala de la skill diseno), sin márgenes sueltos. */}
      <div className="space-y-5">
        <div className="max-w-md">
          <BuscadorSimple
            ruta="/requerimientos/metrado"
            clave="codigo"
            etiqueta="Buscar por código interno"
            marcador="Código interno, RQ o insumo"
          />
        </div>

        {recorridos === null && hayAlgo && (
          <p role="status" className="rounded-[var(--radius-base)] border border-aviso bg-aviso-suave px-3 py-2 text-sm text-texto" data-dias-sin-leer>
            No se pudo leer el recorrido de los requerimientos: quién pidió cada uno, cuántos días lleva esperando y, en los ya
            autorizados, por dónde van. La bandeja sigue sin esos datos. Vuelve a cargar la pantalla en un momento.
          </p>
        )}

        <section aria-labelledby="por-autorizar" className="space-y-3">
          <h2 id="por-autorizar" className="text-sm font-semibold text-texto">
            {autoriza ? 'Esperan tu visto' : 'Esperan el visto de Requerimientos'} <span className="tabular font-normal text-texto-suave">· {porAutorizar.length}</span>
          </h2>
          {autoriza ? (
            // Siempre puesta, también vacía: guarda el que se acaba de decidir. Otra búsqueda es otra lista.
            <ListaQueSeDecide
              key={q}
              filas={filas}
              // También los que no tienen nada decidido, y los anulados: si la autorización dejó
              // de valer, la tarjeta no puede seguir con lo que contestó aquí.
              comoQuedaron={Object.fromEntries([
                ...anulados.map((id) => [id, { estado: '' }]),
                ...abiertos.map((r) => [r.id, { estado: decisiones(r) }]),
              ])}
              vacia={vacia}
            />
          ) : filas.length === 0 ? (
            vacia
          ) : (
            filas.map((f) => <Fragment key={f.id}>{f.nodo}</Fragment>)
          )}
        </section>

        {sinSustento.length > 0 && (
          <section aria-labelledby="sin-sustento" className="space-y-3">
            <div>
              <h2 id="sin-sustento" className="text-sm font-semibold text-texto">
                Esperan el sustento de quien pidió <span className="tabular font-normal text-texto-suave">· {sinSustento.length}</span>
              </h2>
              <p className="text-xs text-texto-suave">
                {cargaMetrado
                  ? 'Se pasan del metrado y todavía nadie escribió por qué. Si el metrado del código está incompleto, amplíalo y dejan de pasarse.'
                  : 'Se pasan del metrado y todavía nadie escribió por qué. Si el metrado del código está incompleto y Diseño lo amplía, dejan de pasarse.'}
              </p>
            </div>
            {sinSustento.map((r) => (
              <Tarjeta key={r.id} className="overflow-hidden" data-rq={r.numero} data-fila-de={r.id}>
                <CabeceraDelRq rq={r} cargaMetrado={cargaMetrado} veMetrado={veMetrado} pidio={pidio(r)} espera={ahora(r)} verQuien />
                <ul className="divide-y divide-borde border-t border-borde">
                  {de(r, ['SIN_SUSTENTO', 'RECHAZADO']).map((l) => {
                    const m = metrado.get(l.id)!
                    const e = ESTADO_METRADO[m.estado]
                    return (
                      <li key={l.item} className="space-y-0.5 px-4 py-3 text-sm">
                        <p className="break-words text-texto">
                          <span className="tabular font-semibold">Ítem {l.item} ·</span> {cantidad(l.cantidad)} {l.unidad} {l.descripcion}{' '}
                          <Insignia tono={e.tono}>{e.etiqueta}</Insignia>
                        </p>
                        <p className="text-xs text-texto-suave">{cuentaDelMetrado(m, l.unidad)}</p>
                        {m.estado === 'RECHAZADO' && m.nota_decision && (
                          <p className="text-xs break-words text-texto-suave">
                            <span className="font-medium text-texto">Por qué no se autorizó:</span> {m.nota_decision}
                          </p>
                        )}
                      </li>
                    )
                  })}
                </ul>
              </Tarjeta>
            ))}
          </section>
        )}

        {autorizados.length > 0 && (
          <section aria-labelledby="ya-autorizados" className="space-y-3" data-ya-autorizados>
            <div>
              <h2 id="ya-autorizados" className="text-sm font-semibold text-texto">
                Ya autorizados <span className="tabular font-normal text-texto-suave">· {todosLosAutorizados.length}</span>
              </h2>
              <p className="text-xs text-texto-suave">
                Siguen abiertos.
                {recorridos !== null && ' Abre su recorrido para ver por dónde van después del visto, quién los tiene y hace cuántos días.'}
                {todosLosAutorizados.length > AUTORIZADOS_A_LA_VISTA &&
                  ` Van los ${AUTORIZADOS_A_LA_VISTA} de visto más reciente; para uno anterior, búscalo por su código.`}
              </p>
            </div>
            {autorizados.map((r) => (
              <Tarjeta key={r.id} className="overflow-hidden" data-rq={r.numero} data-fila-de={r.id} data-autorizado>
                <CabeceraDelRq rq={r} cargaMetrado={cargaMetrado} veMetrado={veMetrado} pidio={pidio(r)} />
                <ul className="divide-y divide-borde border-t border-borde">
                  {autorizadas(r).map((l) => {
                    const m = metrado.get(l.id)!
                    return (
                      <li key={l.item} className="space-y-0.5 px-4 py-3 text-sm">
                        <p className="break-words text-texto">
                          <span className="tabular font-semibold">Ítem {l.item} ·</span> {cantidad(l.cantidad)} {l.unidad} {l.descripcion}{' '}
                          <Insignia tono={ESTADO_METRADO.AUTORIZADO.tono}>
                            {m.decidido_en ? `Autorizado el ${fecha(m.decidido_en)}` : ESTADO_METRADO.AUTORIZADO.etiqueta}
                          </Insignia>
                        </p>
                        {m.nota_decision && (
                          <p className="text-xs break-words text-texto-suave">
                            <span className="font-medium text-texto">Nota del visto:</span> {m.nota_decision}
                          </p>
                        )}
                      </li>
                    )
                  })}
                </ul>
                {/* Si no se pudo leer, ya lo dice el aviso de arriba: no se repite en cada tarjeta. */}
                {recorridos !== null && (
                  <Recorrido pasos={describirRecorridoDelRequerimiento(recorridos.get(r.id) ?? [])} className="border-t border-borde" />
                )}
              </Tarjeta>
            ))}
          </section>
        )}
      </div>
    </>
  )
}

/** Cuántos de los ya autorizados se muestran: los de visto más reciente. */
const AUTORIZADOS_A_LA_VISTA = 20

/**
 * Los otros insumos del mismo RQ que todavía esperan el sustento de quien pidió:
 * aunque autorices los de abajo, Almacén no lo revisa hasta que esos se resuelvan.
 */
function OtrosQueFrenan({ rq, items }: { rq: RequerimientoListado; items: number[] }) {
  if (items.length === 0) return null
  const uno = items.length === 1
  return (
    <p className="border-t border-borde bg-aviso-suave px-4 py-2 text-sm text-texto" data-otros-frenan={rq.numero}>
      {uno ? `El ítem ${items[0]}` : `Los ítems ${listaDeItems(items)}`} de {rq.numero} {uno ? 'espera' : 'esperan'} todavía el sustento de quien pidió:
      Almacén revisa el requerimiento cuando {uno ? 'ese se resuelva' : 'esos se resuelvan'}.
    </p>
  )
}

/** Los insumos que esperan el visto, con su cuenta y su sustento, para quien solo consulta: sin casillas ni botones. */
function InsumosEnConsulta({ insumos }: { insumos: InsumoPorAutorizar[] }) {
  return (
    <ul className="divide-y divide-borde border-t border-borde">
      {insumos.map((i) => (
        <li key={i.item} className="space-y-0.5 px-4 py-3 text-sm" data-por-autorizar={i.item}>
          <p className="break-words text-texto">
            <span className="tabular font-semibold">Ítem {i.item} ·</span> {i.pedido}
          </p>
          <p className="text-xs text-texto-suave">{i.cuenta}</p>
          {i.sustento && (
            <p className="break-words text-texto">
              <span className="font-medium">Sustento:</span> {i.sustento}
              {i.firma && <span className="text-xs text-texto-tenue"> · {i.firma}</span>}
            </p>
          )}
        </li>
      ))}
    </ul>
  )
}

/**
 * Qué RQ es, de qué área y unidad, quién lo pidió y para qué; con el enlace al
 * metrado del código. `espera` es el paso que lo tiene ahora (del recorrido):
 * sus días van junto al número. `verQuien`, cuando no lo tiene quien mira.
 */
function CabeceraDelRq({
  rq,
  cargaMetrado,
  veMetrado,
  pidio,
  espera,
  verQuien = false,
}: {
  rq: RequerimientoListado
  cargaMetrado: boolean
  /** Quien consulta (Gerencia) ve el metrado en Seguimiento, sin ampliarlo. */
  veMetrado: boolean
  /** El puesto de la cuenta que lo registró, nunca su nombre (plan 0). */
  pidio: string | null
  espera?: PasoDelRecorrido
  verQuien?: boolean
}) {
  return (
    <div className="space-y-1 px-4 pt-4 pb-3">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <h3 className="tabular text-base leading-tight font-semibold text-texto">{rq.numero}</h3>
        <span className="text-sm text-texto">
          {rq.area} · <span className="font-mono font-medium">{rq.codigo_interno}</span>
        </span>
        <MientrasEspera id={rq.id}>
          <DiasEnEspera dias={espera?.dias} desde={espera?.en} quien={espera?.puesto} verQuien={verQuien} />
        </MientrasEspera>
      </div>
      {pidio && (
        <p className="text-sm text-texto" data-pidio>
          <span className="text-texto-suave">Pidió:</span> <span className="font-medium">{pidio}</span>
        </p>
      )}
      <p className="text-sm break-words text-texto-suave">{rq.justificacion}</p>
      <p className="text-xs text-texto-tenue">
        {[`Registrado ${fechaHora(rq.creado_en)}`, rq.fecha_requerida ? `se necesita el ${fecha(rq.fecha_requerida)}` : null].filter(Boolean).join(' · ')}
      </p>
      {cargaMetrado && (
        <Link
          href={enlaceDisenoCodigo(rq.codigo_interno, 'materiales')}
          className="inline-flex min-h-11 items-center text-sm font-medium text-acento hover:underline sm:min-h-0"
        >
          Ver o ampliar el metrado de {rq.codigo_interno}
        </Link>
      )}
      {!cargaMetrado && veMetrado && (
        <Link
          href={enlaceSeguimientoCodigo(rq.codigo_interno, 'materiales')}
          className="inline-flex min-h-11 items-center text-sm font-medium text-acento hover:underline sm:min-h-0"
        >
          Ver el metrado de {rq.codigo_interno}
        </Link>
      )}
    </div>
  )
}
