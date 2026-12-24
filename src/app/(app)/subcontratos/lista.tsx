import Link from 'next/link'
import { redirect } from 'next/navigation'

import { BuscadorSimple } from '@/components/estructura/buscador-simple'
import { EncabezadoPagina } from '@/components/estructura/encabezado-pagina'
import { PastillaFiltro } from '@/components/estructura/pastilla-filtro'
import { ReportePorPeriodo } from '@/components/estructura/reporte-por-periodo'
import { Insignia, type Tono } from '@/components/ui/etiqueta-estado'
import { FiltrosPlegables } from '@/components/ui/filtros-plegables'
import { AccionesDeFila, SinDatos, TD, TH, TR, Tabla, TablaCabecera } from '@/components/ui/tabla'
import { Tarjeta } from '@/components/ui/tarjeta'
import { codigosParaElegir } from '@/lib/datos/codigos-para-elegir'
import {
  avanceDeSubcontratosManoObra,
  listarSubcontratistas,
  listarSubcontratos,
  subcontratosConCostoDeGerencia,
  type AvanceDeManoObra,
  type Subcontratista,
  type SubcontratoListado,
} from '@/lib/datos/subcontratos'
import { coincide, palabrasDeBusqueda } from '@/lib/dominio/busqueda'
import { llaveParecido } from '@/lib/dominio/codigos-internos'
import { PERMISOS_DE_LA_LISTA } from '@/lib/dominio/subcontratos'
import {
  DIAS_VENCE_PRONTO,
  ESTADO_COSTO,
  ESTADO_SUBCONTRATO,
  cuandoVence,
  cuentasDeSubcontrato,
  diasParaVencer,
  esperaDeGerencia,
  estadoDeSubcontrato,
  llevaElTipoSubcontrato,
  nombreDeAreaSubcontrato,
  nombreDeTipoSubcontrato,
  permisoDelTipoSubcontrato,
  porQueNoPasaAAdministracion,
  rutaDelSubcontratoParaQuien,
  tipoDeSubcontrato,
  vencePronto,
  type EstadoCosto,
  type TipoSubcontrato,
} from '@/lib/dominio/subcontratos'
import { fecha, hoyLima, moneda } from '@/lib/format'
import { exigirPermiso, puede } from '@/lib/sesion'

import { AvanceReportado } from './avance-reportado'
import { DescargarEstadoDeCuenta } from './estado-de-cuenta'
import { AvisoDelPase, FormularioSubcontratista, NuevoSubcontrato, PasarDeOficina } from './formularios'

export type ParamsSubcontratos = { vista?: string; codigo?: string; q?: string; estado?: string; tipo?: string }

/**
 * La lista de subcontratos de un tipo, o de los dos. Los subcontratos de mano
 * de obra los lleva Recursos Humanos (`/rrhh/subcontratos`, tipo fijo); los
 * demás terceros, Administración (`/subcontratos`). Administración abre los
 * suyos; Tesorería, Gerencia y Contabilidad ven los dos y los distinguen por su
 * etiqueta. Qué lee cada uno lo decide la base (`ver_subcontratos`), y quién
 * puede registrar, la función de cada tipo: aquí solo se pinta el botón de quien
 * puede (migración 20261201500000).
 */
export async function ListaDeSubcontratos({
  tipoFijo,
  ruta,
  searchParams,
}: {
  /** En `/rrhh/subcontratos`, siempre la mano de obra. */
  tipoFijo?: TipoSubcontrato
  ruta: string
  searchParams: Promise<ParamsSubcontratos>
}) {
  const perfil = await exigirPermiso(PERMISOS_DE_LA_LISTA)
  const params = await searchParams
  const veTodos = puede(perfil, ['subcontratos.gestionar', 'subcontratos.ver', 'subcontratos.pagar'])
  // Quien solo lleva la mano de obra no tiene nada que ver con la de Administración: va a la suya.
  if (!tipoFijo && !veTodos) {
    const resto = new URLSearchParams()
    for (const [clave, valor] of Object.entries(params)) if (clave !== 'tipo' && typeof valor === 'string' && valor) resto.set(clave, valor)
    redirect(`/rrhh/subcontratos${resto.size ? `?${resto}` : ''}`)
  }
  const tipo: TipoSubcontrato | 'todos' = tipoFijo
    ? tipoFijo
    : params.tipo === 'MANO_OBRA' || params.tipo === 'OTRO' || params.tipo === 'todos'
      ? params.tipo
      : puede(perfil, 'subcontratos.gestionar')
        ? 'OTRO'
        : 'todos'
  // La base filtra por tipo: el corte de 300 de los ya cerrados no se come los del otro tipo.
  const tipoLeido = tipo === 'todos' ? undefined : tipo
  // Registra quien tiene el permiso del tipo que está viendo; en «Todos» no se registra: no se sabría de qué tipo.
  const gestiona = tipo !== 'todos' && puede(perfil, permisoDelTipoSubcontrato(tipo))
  const llevaManoObra = puede(perfil, 'subcontratos.mano_obra')
  // Quien solo consulta la mano de obra la mira en su lista de siempre, con el filtro puesto.
  if (tipoFijo && !llevaManoObra) redirect('/subcontratos?tipo=MANO_OBRA')
  const conAvance = tipo === 'MANO_OBRA' && llevaManoObra
  const vista = params.vista === 'subcontratistas' ? 'subcontratistas' : 'subcontratos'
  const delTipo = (t: { tipo: string }) => tipo === 'todos' || tipoDeSubcontrato(t.tipo) === tipo
  const titulo = tipo === 'MANO_OBRA' ? 'Subcontratos de mano de obra' : 'Subcontratos'
  const migas = tipo === 'MANO_OBRA' ? [{ titulo: 'Recursos Humanos' }] : [{ titulo: 'Administración' }]

  // En el teléfono va plegado: sus tres pastillas ocupaban dos renglones antes de la lista. El botón dice cuál está puesto, así que no lo cuenta.
  const pestanaTipo = !tipoFijo && veTodos && (
    <div className="mb-2 md:mb-0">
      <FiltrosPlegables
        activos={0}
        etiqueta={`Tipo: ${tipo === 'OTRO' ? 'otros terceros' : tipo === 'MANO_OBRA' ? 'mano de obra' : 'todos'}`}
        data-tipo-de-subcontrato
      >
        <div>
          <p className="mb-1 text-xs font-medium text-texto-suave" aria-hidden>
            Tipo de subcontrato
          </p>
          <PastillaFiltro
            ruta={ruta}
            clave="tipo"
            etiqueta="Tipo de subcontrato"
            opciones={[
              { valor: 'OTRO', etiqueta: 'Otros terceros (Administración)' },
              { valor: 'MANO_OBRA', etiqueta: 'Mano de obra (RR. HH.)' },
              { valor: 'todos', etiqueta: 'Todos' },
            ]}
            params={params}
            activo={tipo}
            className="mb-4"
          />
        </div>
      </FiltrosPlegables>
    </div>
  )

  const pestanas = (
    <PastillaFiltro
      ruta={ruta}
      clave="vista"
      etiqueta="Qué ver"
      opciones={[
        { valor: null, etiqueta: 'Subcontratos' },
        { valor: 'subcontratistas', etiqueta: 'Subcontratistas' },
      ]}
      params={tipoFijo ? {} : { tipo: params.tipo }}
      activo={vista === 'subcontratistas' ? 'subcontratistas' : null}
      className="mb-4"
    />
  )

  if (vista === 'subcontratistas') {
    const buscadoPadron = (params.q ?? '').trim()
    const palabrasPadron = palabrasDeBusqueda(buscadoPadron)
    const subcontratistas = (await listarSubcontratistas(tipoLeido))
      .filter(delTipo)
      .filter((s) => coincide(palabrasPadron, [s.nombre, s.ruc, s.telefono]))
    // Lo que traba pasar a Administración a uno de mano de obra: la ventana lo
    // nombra y no ofrece enviar lo que la base rechazaría.
    const traban: Record<string, { numero: string; motivo: string }[]> = {}
    if (gestiona) {
      for (const sc of await subcontratosConCostoDeGerencia(subcontratistas.filter((s) => s.tipo === 'MANO_OBRA').map((s) => s.id))) {
        const motivo = porQueNoPasaAAdministracion(sc)
        if (motivo && sc.subcontratista) (traban[sc.subcontratista.id] ??= []).push({ numero: sc.numero, motivo })
      }
    }
    return (
      <>
        <EncabezadoPagina
          titulo={tipo === 'MANO_OBRA' ? 'Subcontratistas de mano de obra' : 'Subcontratistas'}
          ayuda={
            tipo === 'MANO_OBRA'
              ? 'Los soldadores y demás oficios que el taller contrata por fuera para producción: personas naturales que cobran con recibos por honorarios, con la cuenta donde Tesorería les paga.'
              : 'Las personas de fuera que hacen trabajos para la casa y cobran con recibos por honorarios, con la cuenta donde Tesorería les paga.'
          }
          migas={[...migas, { titulo: titulo, ruta }, { titulo: 'Subcontratistas' }]}
          acciones={gestiona ? <FormularioSubcontratista tipo={tipo} /> : undefined}
        />
        {pestanaTipo}
        {pestanas}
        <AvisoDelPase />
        <div className="mb-4">
          <BuscadorSimple ruta={ruta} clave="q" etiqueta="Buscar al contratista" marcador="Nombre, apellido o RUC" />
        </div>
        <Padron
          subcontratistas={subcontratistas}
          traban={traban}
          gestiona={gestiona}
          mezclado={tipo === 'todos'}
          buscado={palabrasPadron.length > 0 ? buscadoPadron : null}
          rutaFicha={(id) => `${tipoFijo ? '/rrhh/subcontratos' : '/subcontratos'}/contratistas/${id}`}
        />
      </>
    )
  }

  // El buscador amplio (pedido 10): número, contratista (nombre o apellido, sin
  // tildes y palabra por palabra), RUC, código interno y trabajo. `?codigo=` sigue
  // valiendo para los enlaces de antes y los avisos.
  const buscadoQ = (params.q ?? '').trim()
  const palabras = palabrasDeBusqueda(buscadoQ)
  const buscado = (params.codigo ?? '').trim()
  const conCosto = tipo !== 'OTRO'
  const estado =
    params.estado === 'TERMINADO' ||
    params.estado === 'ANULADO' ||
    params.estado === 'todos' ||
    params.estado === 'pronto' ||
    (conCosto && (params.estado === 'costo' || params.estado === 'observado'))
      ? params.estado
      : // Quien busca a un contratista busca también en sus trabajos cerrados.
        palabras.length > 0
        ? 'todos'
        : 'VIGENTE'
  // «Vencen pronto» (plan 8, entrega 8.2): vigentes cuyo fin pactado cae en los
  // próximos siete días (DKS), o ya pasó (propuesta del hilo), y el supervisor
  // no anotó que terminaron. Por fecha de Lima, y el que vence antes arriba.
  const hoy = hoyLima()
  const [todos, padron, codigos, avances] = await Promise.all([
    listarSubcontratos(tipoLeido),
    gestiona ? listarSubcontratistas(tipoLeido) : Promise.resolve([]),
    gestiona ? codigosParaElegir() : Promise.resolve(null),
    conAvance ? avanceDeSubcontratosManoObra() : Promise.resolve(new Map<string, AvanceDeManoObra>()),
  ])
  const subcontratos = todos.filter(delTipo)
  const subcontratistas = padron.filter(delTipo)
  // El código se compara como en «Códigos internos»: sin mayúsculas, espacios ni signos, y O igual a 0.
  const llave = llaveParecido(buscado)
  const dias = new Map(subcontratos.map((s) => [s.id, diasParaVencer(s, hoy)]))
  const pronto = (s: SubcontratoListado) => vencePronto(dias.get(s.id) ?? null)
  // «Costo sin aprobar»: lo que espera a Gerencia y lo que Gerencia observó (D4).
  const sinAprobar = (s: SubcontratoListado) => esperaDeGerencia(s) !== null
  // Cada uno espera a otro: el por aprobar, a Gerencia; el observado, a RR. HH.
  const porAprobar = (s: SubcontratoListado) => esperaDeGerencia(s) === 'POR_APROBAR'
  const observado = (s: SubcontratoListado) => esperaDeGerencia(s) === 'OBSERVADO'
  const visibles = subcontratos.filter(
    (s) =>
      (estado === 'todos' || (estado === 'pronto' ? pronto(s) : estado === 'costo' ? porAprobar(s) : estado === 'observado' ? observado(s) : s.estado === estado)) &&
      (!buscado || llaveParecido(s.codigo_interno).includes(llave)) &&
      coincide(palabras, [s.numero, s.subcontratista?.nombre, s.subcontratista?.ruc, s.codigo_interno, s.descripcion]),
  )
  if (estado === 'pronto') {
    visibles.sort((a, b) => (dias.get(a.id) ?? 0) - (dias.get(b.id) ?? 0) || a.numero.localeCompare(b.numero))
  }
  const cuenta = (e: string) => subcontratos.filter((s) => s.estado === e).length
  const cuantosPronto = subcontratos.filter(pronto).length
  const cuantosPorAprobar = subcontratos.filter(porAprobar).length
  const cuantosObservados = subcontratos.filter(observado).length
  const busqueda = [buscado ? `el código ${buscado}` : null, palabras.length > 0 ? `«${buscadoQ}»` : null].filter(Boolean).join(' y ')
  // Lo que falta pagar, en soles: los subcontratos en dólares, que son raros, se ven en su fila. El de mano de obra
  // cuyo costo Gerencia no aprobó todavía no lo paga Tesorería (migración 20261214100000): se cuenta aparte.
  const porPagar = subcontratos
    .filter((s) => s.moneda === 'PEN' && !sinAprobar(s))
    .reduce((n, s) => n + cuentasDeSubcontrato(s.monto, s.recibos).porPagar, 0)
  // Los de antes del área (migración 20261017100000): ni Producción ni Acabados los ven hasta que se les ponga.
  const sinArea = subcontratos.filter((s) => s.estado !== 'ANULADO' && !s.area_codigo).length
  const sinPagar = (s: SubcontratoListado) => s.recibos.filter((r) => !r.anulado_en && !r.pagos.some((p) => !p.anulado_en)).length
  const recibosPorPagar = subcontratos.filter((s) => !sinAprobar(s)).reduce((n, s) => n + sinPagar(s), 0)
  const recibosEnEspera = subcontratos.filter(sinAprobar).reduce((n, s) => n + sinPagar(s), 0)

  return (
    <>
      <EncabezadoPagina
        titulo={titulo}
        ayuda={`${
          tipo === 'MANO_OBRA'
            ? 'Los soldadores y demás oficios que el taller contrata por fuera para producción, por código interno de la unidad y para Maestranza, Producción o Acabados. El supervisor del área los ve sin montos y reporta su avance en el reporte diario; aquí lo ves. Recursos Humanos sube sus recibos por honorarios. '
            : 'Los trabajos que se le encargan a una persona de fuera, por código interno de la unidad y para Maestranza, Producción o Acabados, cuyo supervisor los ve sin montos y reporta su avance. '
        }Contra cada uno se suben sus recibos por honorarios; Tesorería los paga y adjunta el voucher. Lo pagado se cuenta en bruto (el neto que deposita Tesorería más la retención), y el saldo es lo pactado menos eso. «Vencen pronto» trae los vigentes cuyo fin pactado cae en los próximos ${DIAS_VENCE_PRONTO} días, o ya pasó sin que el supervisor anotara que terminaron.`}
        migas={[...migas, { titulo }]}
        acciones={
          tipo !== 'OTRO' || gestiona ? (
            <div className="flex flex-wrap gap-2">
              {/* En «Todos» también: Tesorería y Gerencia entran ahí, y el Excel es solo de la mano de obra. */}
              {tipo !== 'OTRO' && <DescargarEstadoDeCuenta hoy={hoy} />}
              {gestiona && <NuevoSubcontrato subcontratistas={subcontratistas} codigos={codigos} tipo={tipo} />}
            </div>
          ) : undefined
        }
      />
      {pestanaTipo}
      {pestanas}

      {gestiona && sinArea > 0 && (
        <p className="mb-4 rounded-lg border border-aviso bg-aviso-suave px-3 py-2 text-sm text-texto" data-sin-area>
          {sinArea === 1 ? 'Un subcontrato no tiene' : `${sinArea} subcontratos no tienen`} área: ni Producción ni Acabados{' '}
          {sinArea === 1 ? 'lo ven' : 'los ven'}. Ábrelo y elige el área con «Corregir».
        </p>
      )}

      {(recibosPorPagar > 0 || recibosEnEspera > 0) && (
        <p className="mb-4 rounded-lg border border-aviso bg-aviso-suave px-3 py-2 text-sm text-texto" data-por-pagar>
          {recibosPorPagar > 0 && (
            <>
              {recibosPorPagar === 1 ? 'Un recibo espera' : `${recibosPorPagar} recibos esperan`} el pago de Tesorería
              {porPagar > 0 && (
                <>
                  {' '}
                  por <span className="tabular whitespace-nowrap font-semibold">{moneda(porPagar)}</span> neto
                </>
              )}
              .{recibosEnEspera > 0 && ' '}
            </>
          )}
          {recibosEnEspera > 0 && (
            <span data-recibos-esperan-gerencia={recibosEnEspera}>
              {recibosEnEspera === 1 ? 'Un recibo se paga' : `${recibosEnEspera} recibos se pagan`} cuando Gerencia apruebe el costo de su
              subcontrato.
            </span>
          )}
        </p>
      )}

      <div className="mb-4 space-y-3">
        <BuscadorSimple
          ruta={ruta}
          clave="q"
          etiqueta="Buscar subcontrato o contratista"
          marcador="Nombre, RUC, código o SC-"
        />
        {buscado && (
          <p className="text-xs text-texto-suave" data-filtro-codigo>
            Solo el código interno {buscado}.{' '}
            <Link href={ruta + (tipoFijo || !params.tipo ? '' : `?tipo=${params.tipo}`)} className="font-medium text-acento hover:underline">
              Quitar
            </Link>
          </p>
        )}
        <PastillaFiltro
          ruta={ruta}
          clave="estado"
          etiqueta="Estado"
          opciones={[
            { valor: null, etiqueta: `Vigentes (${cuenta('VIGENTE')})` },
            { valor: 'pronto', etiqueta: `Vencen pronto (${cuantosPronto})` },
            ...(conCosto
              ? [
                  { valor: 'costo', etiqueta: `Costo por aprobar (${cuantosPorAprobar})` },
                  { valor: 'observado', etiqueta: `Costo observado (${cuantosObservados})` },
                ]
              : []),
            { valor: 'TERMINADO', etiqueta: `Terminados (${cuenta('TERMINADO')})` },
            { valor: 'ANULADO', etiqueta: `Anulados (${cuenta('ANULADO')})` },
            { valor: 'todos', etiqueta: 'Todos' },
          ]}
          params={params}
          activo={estado === 'VIGENTE' ? null : estado}
        />
        {/* Cuántos trabajos tuvo cada contratista, por periodo (pedidos 12 y 14). */}
        <ReportePorPeriodo
          ruta="/subcontratos/reporte"
          hoy={hoy}
          que="los trabajos de los contratistas"
          filtros={{
            ...(tipo !== 'todos' ? { tipo } : {}),
            ...(palabras.length > 0 ? { q: buscadoQ } : {}),
          }}
          detalle={[
            tipo === 'todos' ? 'de los dos tipos' : tipo === 'MANO_OBRA' ? 'solo la mano de obra' : 'solo los otros terceros',
            palabras.length > 0 ? `la búsqueda «${buscadoQ}»` : null,
            'sin los anulados',
          ]
            .filter(Boolean)
            .join(', ')}
        />
      </div>

      <Tarjeta className="overflow-hidden">
        <Tabla>
          <TablaCabecera>
            <tr>
              <TH>Subcontrato</TH>
              <TH className="hidden md:table-cell">Código y área</TH>
              <TH className="hidden text-right sm:table-cell">Pactado</TH>
              <TH className="hidden text-right xl:table-cell">Recibido</TH>
              <TH className="hidden text-right sm:table-cell">Pagado y saldo</TH>
              <TH className="hidden sm:table-cell">En qué va</TH>
            </tr>
          </TablaCabecera>
          <tbody>
            {visibles.length === 0 ? (
              <SinDatos
                titulo={
                  busqueda && estado === 'pronto'
                    ? `Con ${busqueda}, ninguno vence pronto`
                    : busqueda
                    ? `Nada con ${busqueda} aquí`
                    : estado === 'costo'
                      ? 'Ningún costo espera a Gerencia'
                    : estado === 'observado'
                      ? 'Ningún costo observado por responder'
                    : estado === 'VIGENTE'
                      ? 'No hay subcontratos vigentes'
                      : estado === 'pronto'
                        ? `Ninguno vence en los próximos ${DIAS_VENCE_PRONTO} días`
                        : 'No hay subcontratos aquí'
                }
                descripcion={
                  busqueda && estado === 'pronto'
                    ? 'Puede estar entre los vigentes que vencen más adelante: elige «Vigentes» o «Todos».'
                    : busqueda
                    ? estado === 'VIGENTE'
                      ? 'Puede estar entre los terminados: elige «Todos», o revisa cómo está escrito.'
                      : 'Revisa cómo está escrito, elige «Todos» o borra la búsqueda.'
                    : estado === 'costo'
                      ? 'Aquí aparecen los de mano de obra cuyo costo espera que Gerencia lo apruebe. Los que Gerencia observó están en «Costo observado».'
                    : estado === 'observado'
                      ? 'Aquí aparecen los de mano de obra cuyo costo observó Gerencia: RR. HH. le responde desde cada subcontrato.'
                    : estado === 'pronto'
                      ? `Aquí aparecen los vigentes ${DIAS_VENCE_PRONTO} días antes de su fecha de fin, y los que ya la pasaron sin que el supervisor anote que terminaron. Para ver todos, elige «Vigentes».`
                      : gestiona
                      ? 'Registra el primero con «Nuevo subcontrato». Si la persona no está en el padrón, dala de alta en «Subcontratistas».'
                      : tipo === 'todos'
                        ? 'Administración registra los suyos y Recursos Humanos los de mano de obra; aparecen aquí con su número. Elige un tipo para registrar uno.'
                        : `${llevaElTipoSubcontrato(tipo)} los registra; aparecen aquí con su número.`
                }
              />
            ) : (
              visibles.map((s) => (
                <FilaSubcontrato key={s.id} s={s} dias={dias.get(s.id) ?? null} avance={conAvance ? (avances.get(s.id) ?? null) : undefined} mostrarTipo={tipo === 'todos'} llevaManoObra={llevaManoObra} />
              ))
            )}
          </tbody>
        </Tabla>
      </Tarjeta>
    </>
  )
}

function FilaSubcontrato({
  s,
  dias,
  avance,
  mostrarTipo,
  llevaManoObra,
}: {
  s: SubcontratoListado
  dias: number | null
  /** El avance que Producción reportó (solo en la mano de obra, para RR. HH.); `null`, nadie lo reportó; `undefined`, no se muestra. */
  avance?: AvanceDeManoObra | null
  mostrarTipo: boolean
  llevaManoObra: boolean
}) {
  const c = cuentasDeSubcontrato(s.monto, s.recibos)
  const def = ESTADO_SUBCONTRATO[estadoDeSubcontrato(s.estado)]
  const anulado = s.estado === 'ANULADO'
  const recibido = (
    <>
      <span className="whitespace-nowrap">Recibido {moneda(c.recibido, s.moneda)}</span> ·{' '}
      <span className="whitespace-nowrap">{c.recibos} {c.recibos === 1 ? 'recibo' : 'recibos'}</span>
    </>
  )
  return (
    <TR data-subcontrato={s.numero}>
      <TD>
        <Link href={`${rutaDelSubcontratoParaQuien(tipoDeSubcontrato(s.tipo), llevaManoObra)}/${s.id}`} className={`tabular inline-flex min-h-11 items-center font-semibold text-acento hover:underline sm:min-h-0 ${anulado ? 'line-through' : ''}`}>
          {s.numero}
        </Link>
        {mostrarTipo && (
          <Insignia tono="neutro" className="ml-2" data-tipo={s.tipo}>
            {nombreDeTipoSubcontrato(s.tipo)}
          </Insignia>
        )}
        <p className="text-xs text-texto">{s.subcontratista?.nombre ?? 'Subcontratista de la otra oficina'}</p>
        <p className="mt-1 line-clamp-2 text-xs text-texto-suave">{s.descripcion}</p>
        {(s.fecha_inicio || s.fecha_fin) && (
          <p className="tabular text-xs text-texto-suave" data-fechas-contrato>
            Contrato: {fecha(s.fecha_inicio)} → {fecha(s.fecha_fin)}
          </p>
        )}
        {/* Las reales las anota el supervisor del área en su reporte. */}
        {s.inicio_real && (
          <p className="tabular text-xs text-texto-suave" data-fechas-reales>
            Real: {fecha(s.inicio_real)} → {s.fin_real ? fecha(s.fin_real) : 'todavía no termina'}
          </p>
        )}
        {avance !== undefined && s.estado !== 'ANULADO' && (
          <AvanceReportado numero={s.numero} estado={s.estado} areaCodigo={s.area_codigo} avance={avance} />
        )}
        {vencePronto(dias) && dias !== null && (
          <p className="mt-1" data-vence>
            <Insignia tono={dias < 0 ? 'peligro' : 'aviso'}>{cuandoVence(dias)}</Insignia>
          </p>
        )}
        {s.fin_real && s.estado === 'VIGENTE' && (
          <p className="mt-1" data-termino-segun-supervisor>
            <Insignia tono="aviso">Terminó según el supervisor</Insignia>
          </p>
        )}
        {s.motivo_anulacion && <p className="mt-1 text-xs text-peligro">Anulado: {s.motivo_anulacion}</p>}
        <p className="tabular mt-1 text-xs font-medium text-texto md:hidden" data-codigo>
          {s.codigo_interno} · <Area codigo={s.area_codigo} />
        </p>
        {/* La columna «Recibido» aparece desde 1280 px: a 1024 la tabla se salía y cortaba «Por pagar». */}
        <p className="tabular mt-1 hidden text-xs text-texto-suave sm:block xl:hidden" data-recibido>
          {recibido}
        </p>
        {/* En el teléfono, lo pactado y en qué va van aquí: la tabla no cabe con sus columnas. */}
        <div className="mt-2 space-y-1 sm:hidden">
          <p className="tabular text-sm font-semibold text-texto">{moneda(s.monto, s.moneda)} pactado</p>
          <p className="tabular text-xs text-texto-suave" data-recibido>
            {recibido}
          </p>
          <PagadoYSaldo cuentas={c} monedaSc={s.moneda} anulado={anulado} enLinea />
          <EnQueVa tono={def.tono} etiqueta={def.etiqueta} cuentas={c} monedaSc={s.moneda} costo={anulado ? null : s.costo_estado} />
        </div>
      </TD>
      <TD className="hidden md:table-cell">
        <p className="tabular font-medium text-texto">{s.codigo_interno}</p>
        <p className="text-xs" data-area>
          <Area codigo={s.area_codigo} />
        </p>
      </TD>
      <TD className="tabular hidden text-right whitespace-nowrap sm:table-cell">{moneda(s.monto, s.moneda)}</TD>
      <TD className="tabular hidden text-right whitespace-nowrap xl:table-cell">
        {moneda(c.recibido, s.moneda)}
        <p className="text-xs text-texto-suave">
          {c.recibos} {c.recibos === 1 ? 'recibo' : 'recibos'}
        </p>
      </TD>
      <TD className="tabular hidden text-right whitespace-nowrap sm:table-cell" data-pagado-y-saldo>
        <PagadoYSaldo cuentas={c} monedaSc={s.moneda} anulado={anulado} />
      </TD>
      <TD className="hidden sm:table-cell">
        <EnQueVa tono={def.tono} etiqueta={def.etiqueta} cuentas={c} monedaSc={s.moneda} costo={anulado ? null : s.costo_estado} />
      </TD>
    </TR>
  )
}

/**
 * Lo pagado contra lo pactado y lo que falta (plan 8, entrega 8.2). Pagado es
 * el bruto de los recibos pagados (`cuentasDeSubcontrato`). Un anulado no tiene
 * saldo: no se le debe nada, y para anularlo no puede tener recibos vigentes.
 */
function PagadoYSaldo({
  cuentas: c,
  monedaSc,
  anulado,
  enLinea = false,
}: {
  cuentas: ReturnType<typeof cuentasDeSubcontrato>
  monedaSc: 'PEN' | 'USD'
  anulado: boolean
  enLinea?: boolean
}) {
  if (anulado || c.pagadoBruto === 0) {
    const texto = anulado ? 'Anulado: no se paga' : enLinea ? 'Nada pagado todavía' : 'Nada pagado'
    return enLinea ? (
      <p className="text-xs text-texto-suave" data-pagado-y-saldo>
        {texto}
      </p>
    ) : (
      <span className="text-xs text-texto-suave">{texto}</span>
    )
  }
  const saldo =
    c.saldo > 0 ? (
      <span className="text-texto">Saldo {moneda(c.saldo, monedaSc)}</span>
    ) : c.saldo === 0 ? (
      <span className="text-exito">Sin saldo</span>
    ) : (
      <span className="text-peligro">Pagado de más {moneda(-c.saldo, monedaSc)}</span>
    )
  if (enLinea) {
    return (
      <p className="tabular text-xs text-texto-suave" data-pagado-y-saldo>
        Pagado {moneda(c.pagadoBruto, monedaSc)} en bruto · {saldo}
      </p>
    )
  }
  return (
    <>
      <span className="text-texto">{moneda(c.pagadoBruto, monedaSc)}</span>
      <p className="text-xs">{saldo}</p>
    </>
  )
}

/** Para qué área va, o el aviso de que todavía no tiene. */
function Area({ codigo }: { codigo: string | null }) {
  const nombre = nombreDeAreaSubcontrato(codigo)
  return nombre ? <span className="text-texto-suave">{nombre}</span> : <span className="text-aviso">Sin área</span>
}

function EnQueVa({
  tono,
  etiqueta,
  cuentas: c,
  monedaSc,
  costo,
}: {
  tono: Tono
  etiqueta: string
  cuentas: ReturnType<typeof cuentasDeSubcontrato>
  monedaSc: 'PEN' | 'USD'
  /** Solo lo que es la excepción: el aprobado no lleva insignia (un aviso en todas las filas deja de avisar). */
  costo: EstadoCosto | null
}) {
  return (
    <div className="flex flex-wrap gap-1">
      <Insignia tono={tono}>{etiqueta}</Insignia>
      {costo && costo !== 'APROBADO' && (
        <Insignia tono={ESTADO_COSTO[costo].tono} data-costo={costo}>
          {ESTADO_COSTO[costo].etiqueta}
        </Insignia>
      )}
      {/* Lo que espera a Gerencia no se dice «por pagar»: Tesorería no lo paga todavía (como en su pantalla y la ficha).
          Ni «espera a Gerencia» con una cifra al lado: se leía como lo que Gerencia aprueba, que es otra. */}
      {c.porPagar > 0 &&
        (costo === 'POR_APROBAR' || costo === 'OBSERVADO' ? (
          <Insignia tono="neutro" data-espera-gerencia={costo}>
            Recibos sin pagar {moneda(c.porPagar, monedaSc)}
          </Insignia>
        ) : (
          <Insignia tono="aviso">Por pagar {moneda(c.porPagar, monedaSc)}</Insignia>
        ))}
      {c.recibos > 0 && c.porPagar === 0 && <Insignia tono="exito">Recibos pagados</Insignia>}
    </div>
  )
}

function Padron({
  subcontratistas,
  traban,
  gestiona,
  mezclado,
  buscado,
  rutaFicha,
}: {
  subcontratistas: Subcontratista[]
  traban: Record<string, { numero: string; motivo: string }[]>
  gestiona: boolean
  mezclado: boolean
  buscado: string | null
  rutaFicha: (id: string) => string
}) {
  return (
    <Tarjeta className="overflow-hidden">
      <Tabla apilada>
        <TablaCabecera>
          <tr>
            <TH>Subcontratista</TH>
            <TH className="hidden md:table-cell">Cuenta donde se le paga</TH>
            {gestiona && (
              <TH className="text-right">
                <span className="sr-only">Acciones</span>
              </TH>
            )}
          </tr>
        </TablaCabecera>
        <tbody>
          {subcontratistas.length === 0 && buscado ? (
            <SinDatos titulo={`Nadie en el padrón con «${buscado}»`} descripcion="Revisa cómo está escrito, o busca por el RUC." />
          ) : subcontratistas.length === 0 ? (
            <SinDatos
              titulo="El padrón está vacío"
              descripcion={gestiona ? 'Da de alta al primero con «Nuevo subcontratista»: su RUC, su nombre y su cuenta.' : 'Administración los da de alta, y Recursos Humanos a los de mano de obra.'}
            />
          ) : (
            subcontratistas.map((s) => (
              <TR key={s.id} data-subcontratista={s.ruc} className={s.activo ? '' : 'opacity-60'}>
                <TD>
                  <p className="font-medium text-texto">
                    <Link href={rutaFicha(s.id)} className="-my-3 inline-block py-3 text-acento hover:underline" data-ficha-contratista>
                      {s.nombre}
                    </Link>
                    {mezclado && (
                      <Insignia tono="neutro" className="ml-2">
                        {nombreDeTipoSubcontrato(s.tipo)}
                      </Insignia>
                    )}
                  </p>
                  <p className="tabular text-xs text-texto-suave">
                    RUC {s.ruc}
                    {s.telefono && ` · ${s.telefono}`}
                  </p>
                  {!s.activo && (
                    <Insignia tono="neutro" className="mt-1">
                      Dado de baja
                    </Insignia>
                  )}
                  <p className="mt-1 text-xs text-texto-suave md:hidden">
                    <Cuenta s={s} />
                  </p>
                </TD>
                <TD className="hidden text-sm md:table-cell">
                  <Cuenta s={s} />
                </TD>
                {gestiona && (
                  <TD className="md:text-right">
                    <AccionesDeFila>
                      <FormularioSubcontratista subcontratista={s} tipo={s.tipo} />
                      {s.activo && <PasarDeOficina subcontratista={s} traban={traban[s.id] ?? []} />}
                    </AccionesDeFila>
                  </TD>
                )}
              </TR>
            ))
          )}
        </tbody>
      </Tabla>
    </Tarjeta>
  )
}

function Cuenta({ s }: { s: Pick<Subcontratista, 'banco' | 'numero_cuenta' | 'cci'> }) {
  if (!s.numero_cuenta && !s.cci) return <span className="text-aviso">Sin cuenta: Tesorería no sabrá dónde pagarle</span>
  return (
    <>
      {s.banco}
      {s.numero_cuenta && (
        <>
          {' · '}
          <span className="tabular text-texto">{s.numero_cuenta}</span>
        </>
      )}
      {s.cci && <span className="tabular"> · CCI {s.cci}</span>}
    </>
  )
}
