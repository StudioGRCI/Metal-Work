import { ChevronRight } from 'lucide-react'
import Link from 'next/link'
import { notFound } from 'next/navigation'

import { EncabezadoPagina } from '@/components/estructura/encabezado-pagina'
import { Insignia } from '@/components/ui/etiqueta-estado'
import { Pliegue } from '@/components/ui/seccion-desplegable'
import { AccionesDeFila, DetalleEnTelefono, SinDatos, TD, TH, TR, Tabla, TablaCabecera } from '@/components/ui/tabla'
import { Tarjeta, TarjetaCabecera } from '@/components/ui/tarjeta'
import { areasConObjetivos, puestosDe, renglonesDeLasAreas, type AreaConObjetivos, type RenglonDeArea } from '@/lib/datos/objetivos'
import { diaUno, momentoDelRenglon } from '@/lib/dominio/objetivos'
import { mesesParaElegir, metaEnPalabras, ultimoMes } from '@/lib/dominio/objetivos-texto'
import { mesDeLima } from '@/lib/dominio/rrhh'
import { cantidad, fecha, hoyLima, mesLargo } from '@/lib/format'
import { editaComoRrhh, exigirPermiso } from '@/lib/sesion'

import { AgregarRenglon, CorregirRenglon, RetirarRenglon } from './formulario'

export const metadata = { title: 'Funciones y objetivos de las áreas' }

const AYUDA =
  'Lo que cada área hace según el Manual de Organización y Funciones (MW-MAN-RRH-01) y los objetivos que mide cada mes, con su meta y su peso. El jefe de cada área los presenta en su informe mensual. Los registra Recursos Humanos; Gerencia los consulta. No se borran: se retiran desde un mes, con su motivo.'

/** Cuánto pesan los objetivos que rigen este mes. */
const pesoQueRige = (renglones: RenglonDeArea[], mes: string) =>
  renglones
    .filter((r) => r.tipo === 'OBJETIVO' && momentoDelRenglon(r, mes) === 'rige')
    .reduce((suma, r) => suma + (r.peso ?? 0), 0)

/** Cómo está un área para el informe del mes. */
function estadoDelArea(renglones: RenglonDeArea[], mes: string) {
  const rigen = renglones.filter((r) => momentoDelRenglon(r, mes) === 'rige')
  const funciones = rigen.filter((r) => r.tipo === 'FUNCION').length
  const objetivos = rigen.filter((r) => r.tipo === 'OBJETIVO').length
  const peso = Math.round(pesoQueRige(renglones, mes) * 100) / 100
  if (funciones === 0 && objetivos === 0) return { funciones, objetivos, peso, tono: 'neutro' as const, texto: 'Sin registrar' }
  if (objetivos === 0) return { funciones, objetivos, peso, tono: 'aviso' as const, texto: 'Sin objetivos' }
  if (peso !== 100) return { funciones, objetivos, peso, tono: 'aviso' as const, texto: `Pesos suman ${cantidad(peso)} %` }
  if (funciones === 0) return { funciones, objetivos, peso, tono: 'aviso' as const, texto: 'Sin funciones' }
  return { funciones, objetivos, peso, tono: 'exito' as const, texto: 'Listo' }
}

function Responsable({ area }: { area: AreaConObjetivos }) {
  if (!area.responsable) {
    return (
      // Sin color: le pasa a casi todas las áreas hasta que el administrador
      // asigne las cuentas, y un aviso en cada fila deja de avisar.
      <span className="text-texto-tenue">
        Sin cuenta responsable{area.encargado ? ` (organigrama: ${area.encargado})` : ''}
      </span>
    )
  }
  return (
    <span>
      {area.responsable.etiqueta}
      {!area.responsable.activo && <span className="text-aviso"> · cuenta dada de baja</span>}
    </span>
  )
}

export default async function PaginaObjetivos({ searchParams }: PageProps<'/rrhh/objetivos'>) {
  const perfil = await exigirPermiso(['rrhh.objetivos', 'rrhh.objetivos_ver'])
  const registra = editaComoRrhh(perfil, 'rrhh.objetivos')
  const params = await searchParams
  const mes = mesDeLima(hoyLima())

  const pedida = typeof params.area === 'string' ? params.area.toUpperCase() : null
  // Sin área pedida hacen falta las dos lecturas: van a la vez.
  const [areas, todos] = await Promise.all([areasConObjetivos(), pedida ? null : renglonesDeLasAreas()])
  const area = pedida ? areas.find((a) => a.codigo === pedida) : undefined

  if (area) return <DetalleDelArea area={area} mes={mes} registra={registra} />
  // Un área que no lleva objetivos (o un código mal escrito) no cae callada en la lista.
  if (pedida) notFound()

  const renglones = todos ?? (await renglonesDeLasAreas())
  const porArea = new Map<string, RenglonDeArea[]>()
  for (const r of renglones) porArea.set(r.area_id, [...(porArea.get(r.area_id) ?? []), r])
  const estados = areas.map((a) => ({ area: a, ...estadoDelArea(porArea.get(a.id) ?? [], mes) }))
  const listas = estados.filter((e) => e.tono === 'exito').length

  return (
    <>
      <EncabezadoPagina
        titulo="Funciones y objetivos"
        descripcion={`${listas} de ${areas.length} áreas listas para el informe de ${mesLargo(diaUno(mes))}`}
        ayuda={AYUDA}
        migas={[{ titulo: 'Recursos Humanos' }, { titulo: 'Funciones y objetivos' }]}
      />
      <Tarjeta className="overflow-hidden">
        <TarjetaCabecera
          titulo="Áreas"
          descripcion="Elige un área para ver o registrar sus funciones y objetivos."
          ayuda="«Listo» es un área con al menos una función del MOF, al menos un objetivo y los pesos de sus objetivos sumando 100 %. Cuenta lo que rige este mes."
        />
        <Tabla>
          <TablaCabecera>
            <tr>
              <TH>Área</TH>
              <TH className="hidden md:table-cell">Responsable</TH>
              <TH className="hidden text-right sm:table-cell">Funciones</TH>
              <TH className="hidden text-right sm:table-cell">Objetivos</TH>
              <TH className="text-right">Estado</TH>
            </tr>
          </TablaCabecera>
          <tbody>
            {estados.length === 0 ? (
              <SinDatos colSpan={5} titulo="No hay áreas activas" descripcion="El administrador las activa en Configuración." />
            ) : (
              estados.map((e) => (
                <TR key={e.area.id} className="relative">
                  <TD>
                    <Link
                      href={`/rrhh/objetivos?area=${e.area.codigo}`}
                      className="inline-flex min-h-11 items-center gap-1 font-medium text-acento after:absolute after:inset-0 hover:underline sm:min-h-0"
                    >
                      {e.area.nombre}
                      <ChevronRight aria-hidden className="size-4" />
                    </Link>
                    <DetalleEnTelefono className="md:hidden">
                      <p className="text-xs text-texto-suave">
                        <Responsable area={e.area} />
                      </p>
                      <p className="text-xs text-texto-suave sm:hidden">
                        <span className="tabular">{e.funciones}</span> {e.funciones === 1 ? 'función' : 'funciones'} ·{' '}
                        <span className="tabular">{e.objetivos}</span> {e.objetivos === 1 ? 'objetivo' : 'objetivos'}
                      </p>
                    </DetalleEnTelefono>
                  </TD>
                  <TD className="hidden text-texto-suave md:table-cell">
                    <Responsable area={e.area} />
                  </TD>
                  <TD className="tabular hidden text-right sm:table-cell">{e.funciones}</TD>
                  <TD className="tabular hidden text-right sm:table-cell">{e.objetivos}</TD>
                  <TD className="text-right">
                    <Insignia tono={e.tono}>{e.texto}</Insignia>
                  </TD>
                </TR>
              ))
            )}
          </tbody>
        </Tabla>
      </Tarjeta>
    </>
  )
}

async function DetalleDelArea({ area, mes, registra }: { area: AreaConObjetivos; mes: string; registra: boolean }) {
  const renglones = await renglonesDeLasAreas(area.id)
  const vigentes = renglones.filter((r) => momentoDelRenglon(r, mes) !== 'retirado')
  const retirados = renglones.filter((r) => momentoDelRenglon(r, mes) === 'retirado')
  const objetivos = vigentes.filter((r) => r.tipo === 'OBJETIVO')
  const funciones = vigentes.filter((r) => r.tipo === 'FUNCION')
  const peso = Math.round(pesoQueRige(renglones, mes) * 100) / 100
  const meses = mesesParaElegir(mes)
  const quienes = await puestosDe([...new Set(retirados.map((r) => r.retirado_por).filter((x): x is string => Boolean(x)))])
  const datosArea = { id: area.id, codigo: area.codigo, nombre: area.nombre }

  // Desde cuándo y hasta cuándo, si no es «desde siempre y sin fin».
  const vigencia = (r: RenglonDeArea) => {
    const partes: string[] = []
    if (momentoDelRenglon(r, mes) === 'por_empezar') partes.push(`Desde ${mesLargo(r.vigente_desde)}`)
    if (r.retirado_desde) partes.push(`Hasta ${ultimoMes(r.retirado_desde)}`)
    return partes
  }
  // Retirar se ofrece desde su mes de inicio (si aún no empieza) o desde el en curso.
  const mesesParaRetirar = (r: RenglonDeArea) => mesesParaElegir(r.vigente_desde > diaUno(mes) ? r.vigente_desde : diaUno(mes))
  const pesoDeLosDemas = (r?: RenglonDeArea) =>
    Math.round((peso - (r && momentoDelRenglon(r, mes) === 'rige' ? (r.peso ?? 0) : 0)) * 100) / 100

  const botones = (r: RenglonDeArea) =>
    registra &&
    !r.retirado_desde && (
      <AccionesDeFila>
        <CorregirRenglon
          id={r.id}
          tipo={r.tipo}
          areaCodigo={area.codigo}
          pesoDeLosDemas={pesoDeLosDemas(r)}
          inicial={{ descripcion: r.descripcion, indicador: r.indicador, meta: r.meta, unidad: r.unidad, sentido: r.sentido, peso: r.peso }}
        />
        <RetirarRenglon id={r.id} descripcion={r.descripcion} areaCodigo={area.codigo} meses={mesesParaRetirar(r)} />
      </AccionesDeFila>
    )

  return (
    <>
      <EncabezadoPagina
        titulo={area.nombre}
        descripcion={
          <>
            Responsable: <Responsable area={area} />
          </>
        }
        ayuda={AYUDA}
        migas={[{ titulo: 'Recursos Humanos' }, { titulo: 'Funciones y objetivos', ruta: '/rrhh/objetivos' }, { titulo: area.nombre }]}
        acciones={
          registra && (
            <div className="flex flex-wrap items-center gap-2">
              <AgregarRenglon tipo="OBJETIVO" area={datosArea} meses={meses} pesoDeLosDemas={peso} />
              <AgregarRenglon tipo="FUNCION" area={datosArea} meses={meses} pesoDeLosDemas={peso} />
            </div>
          )
        }
      />

      <div className="space-y-5">
        <Tarjeta className="overflow-hidden">
          <TarjetaCabecera
            titulo="Objetivos del mes"
            descripcion={
              objetivos.length === 0
                ? undefined
                : `Este mes los pesos suman ${cantidad(peso)} %${peso === 100 ? '.' : ': tienen que sumar 100 %.'}`
            }
            ayuda="Lo que el área tiene que lograr cada mes, con su meta y su peso. El % de logro del área sale de cada objetivo ponderado por su peso. Con «Al menos», más es mejor; con «Como máximo», menos es mejor."
          />
          <Tabla apilada>
            <TablaCabecera>
              <tr>
                <TH className="md:w-1/2">Objetivo</TH>
                <TH data-rotulo="Meta">Meta</TH>
                <TH className="md:text-right">Peso</TH>
                {registra && <TH className="md:w-56">Acciones</TH>}
              </tr>
            </TablaCabecera>
            <tbody>
              {objetivos.length === 0 ? (
                <SinDatos
                  colSpan={4}
                  titulo="Sin objetivos"
                  descripcion={registra ? 'Registra el primero con «Agregar objetivo».' : 'Recursos Humanos los registra.'}
                />
              ) : (
                objetivos.map((r) => (
                  <TR key={r.id}>
                    <TD>
                      <p className="font-medium text-pretty text-texto">{r.descripcion}</p>
                      <p className="mt-0.5 text-xs text-pretty text-texto-suave">Se mide: {r.indicador}</p>
                      {vigencia(r).length > 0 && (
                        <p className="mt-1 flex flex-wrap gap-1">
                          {vigencia(r).map((v) => (
                            <Insignia key={v} tono="info">
                              {v}
                            </Insignia>
                          ))}
                        </p>
                      )}
                    </TD>
                    <TD data-rotulo="Meta" className="whitespace-nowrap">
                      {r.meta !== null && r.unidad && r.sentido ? metaEnPalabras(r.meta, r.unidad, r.sentido) : '—'}
                    </TD>
                    <TD data-rotulo="Peso" className="tabular md:text-right">
                      {cantidad(r.peso ?? 0)} %
                    </TD>
                    {registra && <TD>{botones(r)}</TD>}
                  </TR>
                ))
              )}
            </tbody>
          </Tabla>
        </Tarjeta>

        <Tarjeta className="overflow-hidden">
          <TarjetaCabecera
            titulo="Funciones del MOF"
            ayuda="Lo que el área hace según el Manual de Organización y Funciones. En el informe, el jefe dice si cada una se cumplió."
          />
          <Tabla apilada>
            <TablaCabecera>
              <tr>
                <TH className="hidden w-10 text-right md:table-cell">N.º</TH>
                <TH>Función</TH>
                {registra && <TH className="md:w-56">Acciones</TH>}
              </tr>
            </TablaCabecera>
            <tbody>
              {funciones.length === 0 ? (
                <SinDatos
                  colSpan={3}
                  titulo="Sin funciones"
                  descripcion={registra ? 'Copia las del MOF con «Agregar función».' : 'Recursos Humanos las registra.'}
                />
              ) : (
                funciones.map((r, i) => (
                  <TR key={r.id}>
                    <TD className="tabular hidden text-right text-texto-suave md:table-cell">{i + 1}</TD>
                    <TD>
                      <p className="text-pretty">
                        <span className="tabular text-texto-suave md:hidden">{i + 1}. </span>
                        {r.descripcion}
                      </p>
                      {vigencia(r).length > 0 && (
                        <p className="mt-1 flex flex-wrap gap-1">
                          {vigencia(r).map((v) => (
                            <Insignia key={v} tono="info">
                              {v}
                            </Insignia>
                          ))}
                        </p>
                      )}
                    </TD>
                    {registra && <TD>{botones(r)}</TD>}
                  </TR>
                ))
              )}
            </tbody>
          </Tabla>
        </Tarjeta>

        {retirados.length > 0 && (
          <Tarjeta>
            <div className="px-4 py-1">
              <Pliegue titulo={`Retirados (${retirados.length})`} data-retirados="">
                <ul className="space-y-3 pb-3">
                  {retirados.map((r) => (
                    <li key={r.id} className="space-y-1 border-b border-borde pb-3 text-sm last:border-0 last:pb-0">
                      <p className="text-pretty text-texto">
                        <span className="text-texto-suave">{r.tipo === 'OBJETIVO' ? 'Objetivo' : 'Función'}: </span>
                        {r.descripcion}
                      </p>
                      <p className="text-xs text-texto-suave">
                        {r.retirado_desde === r.vigente_desde
                          ? `Nunca rigió (era desde ${mesLargo(r.vigente_desde)})`
                          : `Rigió de ${mesLargo(r.vigente_desde)} a ${ultimoMes(r.retirado_desde ?? r.vigente_desde)}`}
                        {' · '}
                        Retiró {quienes.get(r.retirado_por ?? '') ?? '—'} el {fecha(r.retirado_en)}
                      </p>
                      <p className="text-xs text-pretty text-texto-suave">Motivo: {r.motivo_retiro}</p>
                    </li>
                  ))}
                </ul>
              </Pliegue>
            </div>
          </Tarjeta>
        )}
      </div>
    </>
  )
}
