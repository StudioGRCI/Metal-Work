import Link from 'next/link'
import { redirect } from 'next/navigation'

import { BuscadorSimple } from '@/components/estructura/buscador-simple'
import { EncabezadoPagina } from '@/components/estructura/encabezado-pagina'
import { PastillaFiltro } from '@/components/estructura/pastilla-filtro'
import { Insignia, type Tono } from '@/components/ui/etiqueta-estado'
import { AccionesDeFila, SinDatos, TD, TH, TR, Tabla, TablaCabecera } from '@/components/ui/tabla'
import { Tarjeta } from '@/components/ui/tarjeta'
import { codigosParaElegir } from '@/lib/datos/codigos-para-elegir'
import {
  avanceDeSubcontratosManoObra,
  listarSubcontratistas,
  listarSubcontratos,
  type AvanceDeManoObra,
  type Subcontratista,
  type SubcontratoListado,
} from '@/lib/datos/subcontratos'
import { llaveParecido } from '@/lib/dominio/codigos-internos'
import { PERMISOS_DE_LA_LISTA } from '@/lib/dominio/subcontratos'
import {
  DIAS_VENCE_PRONTO,
  ESTADO_SUBCONTRATO,
  cuandoVence,
  cuentasDeSubcontrato,
  diasParaVencer,
  estadoDeSubcontrato,
  llevaElTipoSubcontrato,
  nombreDeAreaSubcontrato,
  nombreDeTipoSubcontrato,
  permisoDelTipoSubcontrato,
  rutaDelSubcontratoParaQuien,
  tipoDeSubcontrato,
  vencePronto,
  type TipoSubcontrato,
} from '@/lib/dominio/subcontratos'
import { fecha, hoyLima, moneda } from '@/lib/format'
import { exigirPermiso, puede } from '@/lib/sesion'

import { AvanceReportado } from './avance-reportado'
import { DescargarEstadoDeCuenta } from './estado-de-cuenta'
import { AvisoDelPase, FormularioSubcontratista, NuevoSubcontrato, PasarDeOficina } from './formularios'

export type ParamsSubcontratos = { vista?: string; codigo?: string; estado?: string; tipo?: string }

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

  const pestanaTipo = !tipoFijo && veTodos && (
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
    const subcontratistas = (await listarSubcontratistas(tipoLeido)).filter(delTipo)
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
        <Padron subcontratistas={subcontratistas} gestiona={gestiona} mezclado={tipo === 'todos'} />
      </>
    )
  }

  const buscado = (params.codigo ?? '').trim()
  const estado =
    params.estado === 'TERMINADO' || params.estado === 'ANULADO' || params.estado === 'todos' || params.estado === 'pronto'
      ? params.estado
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
  const visibles = subcontratos.filter(
    (s) =>
      (estado === 'todos' || (estado === 'pronto' ? pronto(s) : s.estado === estado)) &&
      (!buscado || llaveParecido(s.codigo_interno).includes(llave)),
  )
  if (estado === 'pronto') {
    visibles.sort((a, b) => (dias.get(a.id) ?? 0) - (dias.get(b.id) ?? 0) || a.numero.localeCompare(b.numero))
  }
  const cuenta = (e: string) => subcontratos.filter((s) => s.estado === e).length
  const cuantosPronto = subcontratos.filter(pronto).length
  // Lo que falta pagar, en soles: los subcontratos en dólares, que son raros, se ven en su fila.
  const porPagar = subcontratos.filter((s) => s.moneda === 'PEN').reduce((n, s) => n + cuentasDeSubcontrato(s.monto, s.recibos).porPagar, 0)
  // Los de antes del área (migración 20261017100000): ni Producción ni Acabados los ven hasta que se les ponga.
  const sinArea = subcontratos.filter((s) => s.estado !== 'ANULADO' && !s.area_codigo).length
  const recibosPorPagar = subcontratos.reduce(
    (n, s) => n + s.recibos.filter((r) => !r.anulado_en && !r.pagos.some((p) => !p.anulado_en)).length,
    0,
  )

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

      {recibosPorPagar > 0 && (
        <p className="mb-4 rounded-lg border border-aviso bg-aviso-suave px-3 py-2 text-sm text-texto" data-por-pagar>
          {recibosPorPagar === 1 ? 'Un recibo espera' : `${recibosPorPagar} recibos esperan`} el pago de Tesorería
          {porPagar > 0 && (
            <>
              {' '}
              por <span className="tabular whitespace-nowrap font-semibold">{moneda(porPagar)}</span> neto
            </>
          )}
          .
        </p>
      )}

      <div className="mb-4 space-y-3">
        <BuscadorSimple ruta={ruta} clave="codigo" etiqueta="Buscar por código interno" marcador="Código interno, por ejemplo SR_04" />
        <PastillaFiltro
          ruta={ruta}
          clave="estado"
          etiqueta="Estado"
          opciones={[
            { valor: null, etiqueta: `Vigentes (${cuenta('VIGENTE')})` },
            { valor: 'pronto', etiqueta: `Vencen pronto (${cuantosPronto})` },
            { valor: 'TERMINADO', etiqueta: `Terminados (${cuenta('TERMINADO')})` },
            { valor: 'ANULADO', etiqueta: `Anulados (${cuenta('ANULADO')})` },
            { valor: 'todos', etiqueta: 'Todos' },
          ]}
          params={params}
          activo={estado === 'VIGENTE' ? null : estado}
        />
      </div>

      <Tarjeta className="overflow-hidden">
        <Tabla>
          <TablaCabecera>
            <tr>
              <TH>Subcontrato</TH>
              <TH className="hidden md:table-cell">Código y área</TH>
              <TH className="hidden text-right sm:table-cell">Pactado</TH>
              <TH className="hidden text-right lg:table-cell">Recibido</TH>
              <TH className="hidden text-right sm:table-cell">Pagado y saldo</TH>
              <TH className="hidden sm:table-cell">En qué va</TH>
            </tr>
          </TablaCabecera>
          <tbody>
            {visibles.length === 0 ? (
              <SinDatos
                titulo={
                  buscado && estado === 'pronto'
                    ? `Con el código ${buscado}, ninguno vence pronto`
                    : buscado
                    ? `Ningún subcontrato lleva el código ${buscado}`
                    : estado === 'VIGENTE'
                      ? 'No hay subcontratos vigentes'
                      : estado === 'pronto'
                        ? `Ninguno vence en los próximos ${DIAS_VENCE_PRONTO} días`
                        : 'No hay subcontratos aquí'
                }
                descripcion={
                  buscado && estado === 'pronto'
                    ? 'Puede estar entre los vigentes que vencen más adelante: elige «Vigentes» o «Todos».'
                    : buscado
                    ? 'Revisa cómo está escrito o borra la búsqueda para ver todos.'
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
  return (
    <TR data-subcontrato={s.numero}>
      <TD>
        <Link href={`${rutaDelSubcontratoParaQuien(tipoDeSubcontrato(s.tipo), llevaManoObra)}/${s.id}`} className={`tabular font-semibold text-acento hover:underline ${anulado ? 'line-through' : ''}`}>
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
        {/* En el teléfono, lo pactado y en qué va van aquí: la tabla no cabe con sus columnas. */}
        <div className="mt-2 space-y-1 sm:hidden">
          <p className="tabular text-sm font-semibold text-texto">{moneda(s.monto, s.moneda)} pactado</p>
          <PagadoYSaldo cuentas={c} monedaSc={s.moneda} anulado={anulado} enLinea />
          <EnQueVa tono={def.tono} etiqueta={def.etiqueta} cuentas={c} monedaSc={s.moneda} />
        </div>
      </TD>
      <TD className="hidden md:table-cell">
        <p className="tabular font-medium text-texto">{s.codigo_interno}</p>
        <p className="text-xs" data-area>
          <Area codigo={s.area_codigo} />
        </p>
      </TD>
      <TD className="tabular hidden text-right whitespace-nowrap sm:table-cell">{moneda(s.monto, s.moneda)}</TD>
      <TD className="tabular hidden text-right whitespace-nowrap lg:table-cell">
        {moneda(c.recibido, s.moneda)}
        <p className="text-xs text-texto-suave">
          {c.recibos} {c.recibos === 1 ? 'recibo' : 'recibos'}
        </p>
      </TD>
      <TD className="tabular hidden text-right whitespace-nowrap sm:table-cell" data-pagado-y-saldo>
        <PagadoYSaldo cuentas={c} monedaSc={s.moneda} anulado={anulado} />
      </TD>
      <TD className="hidden sm:table-cell">
        <EnQueVa tono={def.tono} etiqueta={def.etiqueta} cuentas={c} monedaSc={s.moneda} />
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
}: {
  tono: Tono
  etiqueta: string
  cuentas: ReturnType<typeof cuentasDeSubcontrato>
  monedaSc: 'PEN' | 'USD'
}) {
  return (
    <div className="flex flex-wrap gap-1">
      <Insignia tono={tono}>{etiqueta}</Insignia>
      {c.porPagar > 0 && <Insignia tono="aviso">Por pagar {moneda(c.porPagar, monedaSc)}</Insignia>}
      {c.recibos > 0 && c.porPagar === 0 && <Insignia tono="exito">Recibos pagados</Insignia>}
    </div>
  )
}

function Padron({ subcontratistas, gestiona, mezclado }: { subcontratistas: Subcontratista[]; gestiona: boolean; mezclado: boolean }) {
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
          {subcontratistas.length === 0 ? (
            <SinDatos
              titulo="El padrón está vacío"
              descripcion={gestiona ? 'Da de alta al primero con «Nuevo subcontratista»: su RUC, su nombre y su cuenta.' : 'Administración los da de alta, y Recursos Humanos a los de mano de obra.'}
            />
          ) : (
            subcontratistas.map((s) => (
              <TR key={s.id} data-subcontratista={s.ruc} className={s.activo ? '' : 'opacity-60'}>
                <TD>
                  <p className="font-medium text-texto">
                    {s.nombre}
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
                      {s.activo && <PasarDeOficina subcontratista={s} />}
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
