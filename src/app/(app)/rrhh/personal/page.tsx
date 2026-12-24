import Link from 'next/link'

import { BuscadorSimple } from '@/components/estructura/buscador-simple'
import { EncabezadoPagina } from '@/components/estructura/encabezado-pagina'
import { FiltroDeFecha } from '@/components/estructura/filtro-de-fecha'
import { Vistas } from '@/components/estructura/vistas'
import { Insignia } from '@/components/ui/etiqueta-estado'
import { AccionesDeFila, SinDatos, TD, TH, TR, Tabla, TablaCabecera } from '@/components/ui/tabla'
import { Tarjeta } from '@/components/ui/tarjeta'
import { areasParaPersonal, listarTrabajadores, periodosAnteriores, porConfirmarDeRrhh, type PorConfirmarDeRrhh, type Trabajador } from '@/lib/datos/rrhh'
import { coincide, palabrasDeBusqueda } from '@/lib/dominio/busqueda'
import { filtroDeFecha } from '@/lib/dominio/periodo'
import { HORAS_DEL_MES, TIPO_CUENTA, cobraEnEfectivo, horaCorta } from '@/lib/dominio/rrhh'
import { fecha, hoyLima, moneda, parteDe, porcentaje } from '@/lib/format'
import { editaComoRrhh, exigirPermiso, puede } from '@/lib/sesion'

import { ControlesTrabajador, NuevoTrabajador } from './formulario'
import { PorConfirmar, type FichaParaConfirmar } from './por-confirmar'

export const metadata = { title: 'Personal de Recursos Humanos' }

const FILTROS = [
  { valor: 'activos', titulo: 'Activos' },
  { valor: 'todos', titulo: 'Todos' },
] as const

export default async function PaginaPersonalRRHH({ searchParams }: PageProps<'/rrhh/personal'>) {
  const perfil = await exigirPermiso(['rrhh.personal', 'asistencia.ver'])
  // RR. HH. registra y corrige; el administrador ve lo mismo, sin botones (migración 20261020167000).
  const ve = puede(perfil, 'rrhh.personal')
  const gestiona = editaComoRrhh(perfil, 'rrhh.personal')
  const hoy = hoyLima()
  const params = await searchParams
  const filtro = params.estado === 'todos' ? 'todos' : 'activos'
  const busqueda = typeof params.q === 'string' ? params.q : ''
  const ingreso = filtroDeFecha(params.ingreso)
  // Los periodos de quien volvió a entrar y el DNI solo los lee RR. HH.
  // Quien Portería o la supervisión registró sin ficha (reglas 30 y 11): lo
  // lee RR. HH. Si no se pudo leer, la lista de siempre sigue y arriba se dice.
  const [todos, areas, periodos, porConfirmar] = await Promise.all([
    listarTrabajadores(filtro, { conDni: ve }),
    areasParaPersonal(),
    ve ? periodosAnteriores() : Promise.resolve(new Map<string, { ingreso: string | null; baja: string }[]>()),
    // RR. HH. la gestiona; quien consulta la asistencia (Gerencia) la ve sin botones.
    ve || puede(perfil, 'asistencia.ver')
      ? porConfirmarDeRrhh().catch((e: unknown) => {
          console.error('[personal] No se pudo leer lo que está por confirmar:', e)
          return null
        })
      : Promise.resolve([] as PorConfirmarDeRrhh[]),
  ])
  // Para confirmar, el personal activo aunque la lista muestre «Todos».
  const AREAS_DE_TALLER = new Set(['MTZ', 'PRD', 'ACB', 'MNT'])
  const fichas: FichaParaConfirmar[] = todos
    .filter((t) => t.activo)
    .map((t) => ({
      id: t.id,
      nombres: t.nombres,
      apellidos: t.apellidos,
      detalle: [t.cargo, t.area?.nombre, t.planilla === 'TALLER' ? 'Planilla de taller' : 'Planilla administrativa'].filter(Boolean).join(' · '),
      taller: t.planilla === 'TALLER' && AREAS_DE_TALLER.has(t.area?.codigo ?? ''),
    }))
  // El buscador (pedido 32 de Administración): por nombre, DNI (solo quien lo ve), cargo o área, y por el
  // año, mes o día en que ingresó, o en que entró antes si volvió. El personal cabe entero en una lectura.
  const palabras = palabrasDeBusqueda(busqueda)
  const personal = todos.filter(
    (t) =>
      coincide(palabras, [t.nombres, t.apellidos, t.dni, t.cargo, t.area?.nombre]) &&
      (ingreso.incluye(t.fecha_ingreso) || (periodos.get(t.id) ?? []).some((q) => ingreso.incluye(q.ingreso))),
  )
  const anioDeHoy = Number(hoy.slice(0, 4))
  const primerAnio = todos.reduce((min, t) => (t.fecha_ingreso ? Math.min(min, Number(t.fecha_ingreso.slice(0, 4))) : min), anioDeHoy)
  const anios = Array.from({ length: anioDeHoy - primerAnio + 1 }, (_, i) => anioDeHoy - i)
  const filtrando = palabras.length > 0 || ingreso.valor !== null

  return (
    <>
      <EncabezadoPagina
        titulo="Personal"
        ayuda={`La ficha de cada persona de planta y oficina: sus datos, ${gestiona ? 'la cuenta donde se le paga, ' : ''}su horario${ve ? ' y lo que gana y lo que cuesta al mes' : ''}. Con el horario, la marca del portero sabe si llegó tarde${ve ? '; con la remuneración se le paga en la planilla diaria; con el costo, sus horas se cargan a cada código interno' : ''}.`}
        migas={[{ titulo: 'Recursos Humanos' }, { titulo: 'Personal' }]}
        acciones={gestiona && <NuevoTrabajador areas={areas} />}
      />

      {porConfirmar === null ? (
        <p role="status" className="mb-5 rounded-xl bg-aviso-suave p-3 text-sm text-texto" data-por-confirmar-sin-leer>
          No se pudo leer quién está por confirmar (lo que Portería o la supervisión registraron sin ficha). Vuelve a cargar la
          pantalla en un momento.
        </p>
      ) : (
        porConfirmar.length > 0 && (
          <div className="mb-5">
            <PorConfirmar personas={porConfirmar} fichas={fichas} gestiona={gestiona} />
          </div>
        )
      )}

      <div className="mb-4 space-y-3">
        <Vistas
          etiqueta="Filtro"
          vistas={FILTROS.map((f) => ({
            clave: f.valor,
            titulo: f.titulo,
            href: conFiltros(f.valor === 'activos' ? null : f.valor, busqueda, ingreso.valor),
            activa: filtro === f.valor,
            cuenta: filtro === f.valor ? personal.length : undefined,
          }))}
        />
        <div className="flex flex-col gap-3 md:flex-row md:items-end">
          <div className="md:w-80">
            <BuscadorSimple ruta="/rrhh/personal" etiqueta="Buscar" marcador={ve ? 'Nombre, DNI, cargo o área' : 'Nombre, cargo o área'} />
          </div>
          <FiltroDeFecha ruta="/rrhh/personal" clave="ingreso" etiqueta="Ingresó en" anios={anios} />
        </div>
      </div>

      <Tarjeta className="overflow-hidden">
        {/* En el teléfono cada persona es una ficha: con los botones al lado el nombre quedaba en 115 px y tres renglones. */}
        <Tabla apilada>
          <TablaCabecera>
            <tr>
              <TH>Persona</TH>
              <TH className="hidden md:table-cell">Horario</TH>
              {/* La cuenta bancaria la lee solo RR. HH. (migración 20261126620000); el administrador ve el sueldo. */}
              {/* Desde 1280: entre 1024 y 1279 le quitaba a la persona su ancho (115 px); ahí la cuenta va bajo el nombre. */}
              {ve && <TH className="hidden xl:table-cell">{gestiona ? 'Cuenta' : 'Sueldo y costo'}</TH>}
              <TH>Planilla</TH>
              {gestiona && (
                // Su ancho, para que «Corregir» y «Dar de baja» vayan en un renglón.
                <TH className="text-right md:w-64">
                  <span className="sr-only">Acciones</span>
                </TH>
              )}
            </tr>
          </TablaCabecera>
          <tbody>
            {personal.length === 0 ? (
              filtrando ? (
                <SinDatos
                  titulo="Nadie coincide con la búsqueda"
                  descripcion={
                    filtro === 'activos'
                      ? 'Prueba con menos palabras, otro año de ingreso o en «Todos», que incluye al personal de baja.'
                      : 'Prueba con menos palabras u otro año de ingreso.'
                  }
                />
              ) : (
                <SinDatos
                  titulo={filtro === 'activos' ? 'No hay personal activo' : 'Todavía no hay nadie registrado'}
                  descripcion={gestiona ? 'Registra a la primera persona con el botón de arriba.' : 'Recursos Humanos registra al personal.'}
                />
              )
            ) : (
              personal.map((t) => (
                <FilaTrabajador key={t.id} trabajador={t} areas={areas} ve={ve} gestiona={gestiona} hoy={hoy} antes={periodos.get(t.id) ?? []} />
              ))
            )}
          </tbody>
        </Tabla>
      </Tarjeta>
    </>
  )
}

/** La dirección de la lista con el estado, la búsqueda y el ingreso que ya están puestos. */
function conFiltros(estado: string | null, q: string, ingreso: string | null) {
  const p = new URLSearchParams()
  if (estado) p.set('estado', estado)
  if (q) p.set('q', q)
  if (ingreso) p.set('ingreso', ingreso)
  const resto = p.toString()
  return resto ? `/rrhh/personal?${resto}` : '/rrhh/personal'
}

/** «+20 % sobre el sueldo»: lo que la persona cuesta de más (o de menos) que lo que gana. */
function sobreElSueldo(costo: number, sueldo: number) {
  const pct = parteDe(costo - sueldo, sueldo)
  if (pct === null) return ''
  return `${pct >= 0 ? '+' : '−'}${porcentaje(Math.abs(pct))} sobre el sueldo`
}

function FilaTrabajador({
  trabajador: t,
  areas,
  ve,
  gestiona,
  hoy,
  antes,
}: {
  trabajador: Trabajador
  areas: { id: string; codigo: string; nombre: string }[]
  /** Ve el sueldo y el costo: RR. HH. y el administrador. La cuenta, solo quien `gestiona`. */
  ve: boolean
  /** Corrige la ficha: solo RR. HH. */
  gestiona: boolean
  hoy: string
  /** Los periodos que ya trabajó antes de volver a entrar. */
  antes: { ingreso: string | null; baja: string }[]
}) {
  const horario = `${horaCorta(t.hora_entrada)} – ${horaCorta(t.hora_salida)}`
  return (
    <TR className={t.activo ? undefined : 'opacity-60'}>
      <TD className="align-top">
        <div className="flex flex-wrap items-center gap-x-2">
          <Link href={`/rrhh/personal/${t.id}`} className="inline-flex min-h-11 items-center font-semibold text-acento underline-offset-2 hover:underline sm:min-h-0" data-hoja={t.id}>
            {t.apellidos}, {t.nombres}
          </Link>
          {/* Solo la excepción lleva insignia: «Activo» salía en verde en todas las fichas. */}
          {!t.activo && <Insignia tono="neutro">De baja</Insignia>}
        </div>
        {t.dni && <p className="tabular text-xs text-texto-suave">DNI {t.dni}</p>}
        {(t.cargo || t.area) && (
          <p className="text-xs text-texto">
            {t.cargo ?? 'Sin cargo'}
            {t.area && ` · ${t.area.nombre}`}
          </p>
        )}
        {/* En el teléfono la columna de la cuenta no cabe: el sueldo y el costo van bajo el nombre. */}
        {ve && (t.remuneracion_mensual || t.costo_mensual) && (
          <p className="text-xs text-texto-suave xl:hidden">
            {t.remuneracion_mensual && (
              <>
                Gana <span className="tabular whitespace-nowrap">{moneda(t.remuneracion_mensual)}</span>
              </>
            )}
            {t.remuneracion_mensual && t.costo_mensual && ' · '}
            {t.costo_mensual && (
              <>
                {/* Sin el «+20 % sobre el sueldo»: en el teléfono sumaba cuatro líneas a cada fila; lo dice la columna en el monitor. */}
                cuesta <span className="tabular whitespace-nowrap">{moneda(t.costo_mensual)}</span>
              </>
            )}
          </p>
        )}
        {gestiona && (
          // Quien cobra en efectivo se dice también en el teléfono: es la excepción.
          <p className={`text-xs text-texto-suave xl:hidden ${t.cuenta && cobraEnEfectivo(t.cuenta.tipo_cuenta) ? '' : 'hidden md:block'}`}>
            {t.cuenta && cobraEnEfectivo(t.cuenta.tipo_cuenta) ? (
              'Cobra en efectivo'
            ) : t.cuenta ? (
              <>
                {t.cuenta.banco} · <span className="tabular">{t.cuenta.numero_cuenta}</span>
              </>
            ) : (
              'Sin cuenta'
            )}
          </p>
        )}
        <p className="tabular text-xs text-texto-suave md:hidden">{horario}</p>
      </TD>
      <TD className="hidden align-top md:table-cell">
        <span className="tabular text-sm text-texto">{horario}</span>
      </TD>
      {ve && (
        <TD className="hidden align-top xl:table-cell">
          {!gestiona ? null : t.cuenta && cobraEnEfectivo(t.cuenta.tipo_cuenta) ? (
            <>
              <p className="text-sm text-texto">Efectivo</p>
              <p className="text-xs text-texto-suave">Firma una constancia en cada pago</p>
            </>
          ) : t.cuenta ? (
            <>
              <p className="text-sm text-texto">
                {t.cuenta.banco} · {TIPO_CUENTA[t.cuenta.tipo_cuenta]?.etiqueta ?? t.cuenta.tipo_cuenta}
              </p>
              <p className="tabular text-xs text-texto-suave">{t.cuenta.numero_cuenta}</p>
              {t.cuenta.cci && <p className="tabular text-xs text-texto-suave">CCI {t.cuenta.cci}</p>}
            </>
          ) : (
            <span className="text-xs text-texto-suave">Sin cuenta</span>
          )}
          <p className="mt-1 text-xs text-texto-suave">
            {t.remuneracion_mensual ? (
              <>
                Gana <span className="tabular">{moneda(t.remuneracion_mensual)}</span> al mes ·{' '}
                <span className="tabular">{moneda(t.remuneracion_mensual / HORAS_DEL_MES)}</span> la hora
              </>
            ) : (
              'Sin remuneración mensual: sus horas validadas esperan para entrar a la planilla diaria'
            )}
          </p>
          <p className="mt-0.5 text-xs text-texto-suave">
            {t.costo_mensual ? (
              <>
                Cuesta <span className="tabular">{moneda(t.costo_mensual)}</span> al mes
                {t.remuneracion_mensual ? ` (${sobreElSueldo(t.costo_mensual, t.remuneracion_mensual)})` : ''} ·{' '}
                <span className="tabular">{moneda(t.costo_mensual / HORAS_DEL_MES)}</span> la hora
              </>
            ) : (
              'Sin costo mensual: no se le pueden cargar horas, y las de los reportes diarios esperan a que se lo pongas'
            )}
          </p>
        </TD>
      )}
      <TD className="align-top">
        <p className="text-xs text-texto-suave" data-planilla={t.planilla}>
          {t.planilla === 'ADMINISTRATIVA' ? 'Planilla administrativa' : 'Planilla de taller'}
        </p>
        <p className="tabular mt-1 text-xs text-texto-suave">
          {t.fecha_ingreso ? `Desde el ${fecha(t.fecha_ingreso)}` : 'Sin fecha de ingreso'}
          {t.fecha_baja && ` · hasta el ${fecha(t.fecha_baja)}`}
        </p>
        {antes.map((q) => (
          <p key={q.baja} className="tabular text-xs text-texto-suave">
            Antes: {q.ingreso ? `del ${fecha(q.ingreso)} ` : ''}al {fecha(q.baja)}
          </p>
        ))}
      </TD>
      {gestiona && (
        <TD className="align-top">
          <AccionesDeFila>
            <ControlesTrabajador trabajador={t} areas={areas} hoy={hoy} />
          </AccionesDeFila>
        </TD>
      )}
    </TR>
  )
}
