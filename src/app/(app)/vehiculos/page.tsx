import { Camera, Clock } from 'lucide-react'
import Link from 'next/link'

import { BuscadorSimple } from '@/components/estructura/buscador-simple'
import { EncabezadoPagina } from '@/components/estructura/encabezado-pagina'
import { FiltroDePeriodo } from '@/components/estructura/filtro-de-periodo'
import { IrALaTarjetaDelAviso } from '@/components/estructura/ir-a-la-tarjeta-del-aviso'
import { ReportePorPeriodo } from '@/components/estructura/reporte-por-periodo'
import { SeleccionDeFiltro } from '@/components/estructura/seleccion-de-filtro'
import { Vistas } from '@/components/estructura/vistas'
import { Insignia } from '@/components/ui/etiqueta-estado'
import { FiltrosPlegables } from '@/components/ui/filtros-plegables'
import { AccionesDeFila, SinDatos, TD, TH, TR, Tabla, TablaCabecera } from '@/components/ui/tabla'
import { Tarjeta } from '@/components/ui/tarjeta'
import { diasEnEspera } from '@/lib/datos/dias-en-espera'
import { vehiculoYAveriaSinEsperar } from '@/lib/datos/reglas-entre-areas'
import {
  cargarVehiculos,
  codigosParaEnlazar,
  codigosParaIngreso,
  deQuienSonLosVehiculos,
  estadosDeSalida,
  otsParaIngreso,
  type CodigoParaIngreso,
  type DeQuienEsElVehiculo,
  type EstadoDeSalida,
  type RegistroVehiculo,
} from '@/lib/datos/vehiculos'
import { diasEntre, textoEnPlanta, textoEstuvo } from '@/lib/dominio/dias-en-planta'
import { SALIDAS_VEHICULO, clienteDelIngreso, filtrosDeVehiculos, ingresoEnFiltros } from '@/lib/dominio/filtro-vehiculos'
import { periodoDeLaUrl } from '@/lib/dominio/periodo'
import { conQueVuelveDelArenado, MOTIVO_VEHICULO } from '@/lib/dominio/requerimientos'
import { comoVaLaOtDelVehiculo, loQueDetieneLaSalida } from '@/lib/dominio/salida-del-vehiculo'
import { REGLAS_DEL_VEHICULO_Y_LA_AVERIA } from '@/lib/dominio/seguir-sin-esperar'
import { placaConGuion, tipoDeVehiculo } from '@/lib/dominio/unidades'
import { diaLima, fechaHora, hoyLima } from '@/lib/format'
import { exigirPermiso, puede } from '@/lib/sesion'

import { ControlesVehiculo } from './controles'
import { AvisoDelEnlace, EnlazarConSuOt } from './enlazar'
import { NuevoIngresoVehiculo } from './formulario'

export const metadata = { title: 'Ingreso y salida de vehículos' }

const VISTAS = [
  { valor: 'en_planta', titulo: 'En planta' },
  { valor: 'historial', titulo: 'Historial' },
] as const

const RUTA = '/vehiculos'
/** Sin filtro, los últimos 300; con búsqueda o con un filtro, hasta 2000 para buscar entre ellos. */
const TOPE_SIN_FILTRO = 300
const TOPE_CON_FILTRO = 2000

export default async function PaginaVehiculos({ searchParams }: PageProps<'/vehiculos'>) {
  const perfil = await exigirPermiso(['vehiculos.registrar', 'vehiculos.ver'])
  const registra = puede(perfil, 'vehiculos.registrar')
  // Administración, que carga las OT, enlaza el ingreso «OT por enlazar» (regla 14).
  const enlaza = puede(perfil, 'ordenes.crear')
  const params = await searchParams
  const vista = params.vista === 'historial' ? 'historial' : 'en_planta'
  const texto = (clave: string) => {
    const v = params[clave]
    return typeof v === 'string' ? v : null
  }
  const hoy = hoyLima()
  // El buscador del pedido 35 de Administración: cliente, RUC o DNI, placa, tipo,
  // motivo y fecha (año, mes, semana o día). La salida, solo en el historial.
  const filtros = filtrosDeVehiculos(texto)
  if (vista === 'en_planta') filtros.salida = null
  const rango = periodoDeLaUrl(texto('periodo'), texto('dia'), hoy)
  const filtrando = Boolean(filtros.q || filtros.motivo || filtros.salida || rango)
  const tope = filtrando ? TOPE_CON_FILTRO : TOPE_SIN_FILTRO
  // Los códigos y las OT que puede elegir quien registra el ingreso no dependen
  // de la lista: se piden a la vez.
  const pidiendoCodigos = registra ? codigosParaIngreso() : Promise.resolve([])
  const pidiendoOts = registra ? otsParaIngreso() : Promise.resolve([])
  // Si hoy la fabricación entra también sin código ni OT (regla 14 en «Avisa»).
  const pidiendoPorEnlazar = registra ? vehiculoYAveriaSinEsperar(REGLAS_DEL_VEHICULO_Y_LA_AVERIA.vehiculoPorEnlazar) : Promise.resolve(false)
  const leidos = await cargarVehiculos(vista, { desde: rango?.desde, hasta: rango?.hasta, motivo: filtros.motivo, tope })
  // El cliente y su RUC o DNI de cada uno, para mostrarlo y para buscarlo. Sin
  // él la lista sigue, con el cliente que se escribió al entrar.
  const quien = await deQuienSonLosVehiculos(leidos.map((r) => r.id)).catch((e: unknown) => {
    console.error('Vehículos: no se pudo leer el cliente de cada ingreso.', e)
    return null
  })
  const filtrados = leidos.filter((r) => ingresoEnFiltros(r, quien?.get(r.id), filtros))
  // A quien enlaza, los que esperan su OT primero: suelen ser los de hoy y quedaban al fondo.
  const esperaSuOt = (r: (typeof filtrados)[number]) => r.ot_por_enlazar && !r.salida_en && !r.anulado_en
  const registros = enlaza ? [...filtrados.filter(esperaSuOt), ...filtrados.filter((r) => !esperaSuOt(r))] : filtrados
  const cortado = leidos.length >= tope
  // Lo que le falta a cada vehículo de trabajo para salir.
  const enPlanta = registros.filter((r) => !r.salida_en && !r.anulado_en).map((r) => r.id)
  const porEnlazar = registros.filter((r) => r.ot_por_enlazar && !r.salida_en && !r.anulado_en)
  const [estados, codigos, ots, entraPorEnlazar, paraEnlazar, dias] = await Promise.all([
    estadosDeSalida(enPlanta),
    pidiendoCodigos,
    pidiendoOts,
    pidiendoPorEnlazar,
    // Los códigos con su OT, solo si a Administración le toca enlazar alguno. Sin
    // ellos la lista sigue: su fila dice que no se pudieron leer.
    enlaza && porEnlazar.length > 0
      ? codigosParaEnlazar().catch((e: unknown) => {
          console.error('Vehículos: no se pudieron leer los códigos para enlazar.', e)
          return null
        })
      : Promise.resolve([]),
    // Los días en planta de cada uno, contados por la base con la fecha de Lima (plan 3,
    // entrega 3.2). Sin ellos la lista sigue con todo lo demás: solo no dice los días.
    diasEnEspera(registros.map((r) => (!r.salida_en && !r.anulado_en ? r.ingreso_en : null))).catch((e: unknown) => {
      console.error('Vehículos: no se pudieron contar los días en planta.', e)
      return null
    }),
  ])

  // Un enlace con lo demás de la URL puesto y un cambio (el motivo, la salida, la vista).
  const con = (cambio: Record<string, string | null>) => {
    const q = new URLSearchParams()
    for (const clave of ['vista', 'q', 'periodo', 'dia', 'motivo', 'salida']) {
      const valor = clave in cambio ? cambio[clave] : texto(clave)
      if (valor) q.set(clave, valor)
    }
    const s = q.toString()
    return s ? `${RUTA}?${s}` : RUTA
  }
  const detalle = [
    filtros.motivo ? `motivo ${MOTIVO_VEHICULO[filtros.motivo]?.etiqueta.toLowerCase() ?? filtros.motivo}` : null,
    filtros.salida ? SALIDAS_VEHICULO.find((s) => s.valor === filtros.salida)?.etiqueta.toLowerCase() : null,
    filtros.q ? `búsqueda «${filtros.q}»` : null,
  ].filter(Boolean).join(' · ')

  return (
    <>
      <EncabezadoPagina
        titulo="Ingreso y salida de vehículos"
        ayuda="Cada vez que un vehículo entra a la planta —para fabricación, mantenimiento, garantía o de vuelta del arenado— y cuándo sale, con fotos de cómo entró y cómo salió: sin al menos una foto al entrar, el ingreso no se registra. La fabricación entra con su código interno; el mantenimiento y la garantía, con el N.º de su OT. En planta va primero el que lleva más días, y cada uno dice cuántos lleva y cómo va su trabajo. El de fabricación sale con el 100 % del avance de su código y la revisión de Tesorería; el de mantenimiento y el de garantía, con su OT terminada y esa revisión. El aviso ámbar es para el que ya terminó y espera algo más, o todavía no tiene su OT. Se busca por cliente, RUC o DNI, placa, chasis, código, tipo de unidad, motivo y fecha de ingreso (año, mes, semana o día), y al pie sale el reporte en Excel o PDF. Reemplaza el seguimiento de portería en Excel."
        migas={[{ titulo: 'Vehículos' }]}
        acciones={registra && <NuevoIngresoVehiculo cuentaId={perfil.id} codigos={codigos} ots={ots} porEnlazar={entraPorEnlazar} />}
      />
      <IrALaTarjetaDelAviso siNoEsta="El vehículo del aviso no está en lo que se ve aquí: puede haber salido. Búscalo por su placa o su código." />

      {/* 20 px entre las vistas y la lista, como entre bloques (la escala de la skill diseno). */}
      <div className="space-y-5">
      {/* Lo que espera a Administración va antes que las vistas y los filtros (la skill diseno, «El orden de una pantalla»). */}
      {enlaza && <AvisoDelEnlace />}
      {enlaza && porEnlazar.length > 0 && (
        <p className="rounded-[var(--radius-base)] bg-aviso-suave px-3 py-2 text-sm text-texto" role="status" data-vehiculos-por-enlazar={porEnlazar.length}>
          {porEnlazar.length === 1 ? 'Un vehículo entró' : `${porEnlazar.length} vehículos entraron`} a fabricación con la OT por enlazar: con su OT
          cargada, usa «Enlazar con su OT» en su fila. {porEnlazar.length === 1 ? 'Va' : 'Van'} primero en la lista.
          {porEnlazar.length === 1 && (
            <a
              href={`#vehiculo-${porEnlazar[0].id}`}
              className="block font-medium text-acento underline underline-offset-2 pointer-coarse:flex pointer-coarse:min-h-11 pointer-coarse:items-center"
            >
              Ir a su fila
            </a>
          )}
          {paraEnlazar === null && ' No se pudieron leer los códigos con OT: vuelve a cargar la pantalla en un momento.'}
        </p>
      )}
      <Vistas
        etiqueta="Vista"
        vistas={VISTAS.map((v) => ({
          clave: v.valor,
          titulo: v.titulo,
          // La búsqueda, la fecha y el motivo siguen al cambiar de vista; la salida es del historial.
          href: con({ vista: v.valor === 'en_planta' ? null : v.valor, salida: null }),
          activa: vista === v.valor,
          cuenta: vista === v.valor ? registros.length : undefined,
        }))}
      />

      <div className="space-y-3" data-filtros-vehiculos>
        <div className="lg:max-w-md">
          <BuscadorSimple ruta={RUTA} etiqueta="Buscar" marcador="Cliente, RUC o DNI, placa, chasis, código o tipo" />
        </div>
        <FiltrosPlegables
          activos={[rango, filtros.motivo, filtros.salida].filter(Boolean).length}
          etiqueta={vista === 'historial' ? 'Filtrar por fecha, motivo y salida' : 'Filtrar por fecha y motivo'}
          data-filtrar-vehiculos
        >
        <FiltroDePeriodo ruta={RUTA} etiqueta="Fecha de ingreso" hoy={hoy} />
        <div className="grid gap-3 sm:grid-cols-2 lg:max-w-2xl">
          <SeleccionDeFiltro
            etiqueta="Motivo de ingreso"
            opciones={[
              { etiqueta: 'Todos los motivos', href: con({ motivo: null }), activa: !filtros.motivo },
              ...Object.entries(MOTIVO_VEHICULO).map(([valor, m]) => ({ etiqueta: m.etiqueta, href: con({ motivo: valor }), activa: filtros.motivo === valor })),
            ]}
          />
          {vista === 'historial' && (
            <SeleccionDeFiltro
              etiqueta="Salida"
              opciones={[
                { etiqueta: 'Todos', href: con({ salida: null }), activa: !filtros.salida },
                ...SALIDAS_VEHICULO.map((s) => ({ etiqueta: s.etiqueta, href: con({ salida: s.valor }), activa: filtros.salida === s.valor })),
              ]}
            />
          )}
        </div>
        </FiltrosPlegables>
      </div>

      {quien === null && leidos.length > 0 && (
        <p className="rounded-[var(--radius-base)] bg-aviso-suave px-3 py-2 text-sm text-texto" role="status" data-clientes-sin-leer>
          No se pudo leer el cliente registrado de cada vehículo: cada uno muestra la empresa que se escribió al entrar, y la búsqueda
          por RUC o DNI no encuentra nada. Vuelve a cargar la pantalla en un momento.
        </p>
      )}
      {cortado && (
        <p className="text-xs text-texto-suave" data-lista-cortada>
          Se leyeron los {tope} ingresos {vista === 'en_planta' ? 'más antiguos' : 'más recientes'}
          {rango || filtros.motivo ? ` que calzan con ${[rango ? 'la fecha' : null, filtros.motivo ? 'el motivo' : null].filter(Boolean).join(' y ')}` : ''}: para ver los
          demás, elige un periodo de fecha más corto.
        </p>
      )}

      {dias === null && vista === 'en_planta' && enPlanta.length > 0 && (
        <p className="rounded-[var(--radius-base)] bg-aviso-suave px-3 py-2 text-sm text-texto" role="status" data-dias-sin-leer>
          No se pudieron contar los días que lleva cada vehículo en la planta. Siguen del que entró primero al último; vuelve a cargar la
          pantalla en un momento para ver los días.
        </p>
      )}

      {/* En el teléfono cada vehículo es una ficha con sus botones en un
          renglón (entrega 4 del plan de orden y diseño): iban uno debajo del
          otro en su columna. */}
      <Tarjeta className="overflow-hidden">
        <Tabla apilada>
          <TablaCabecera>
            <tr>
              {/* Con su ancho: lleva chasis, código, unidad y tipo, y el cliente con su RUC. */}
              <TH className="md:w-1/3">Vehículo</TH>
              <TH className="hidden md:table-cell">Motivo</TH>
              {/* Ingreso y salida desde 1280 px: entre 768 y 1279 (una laptop con el
                  zoom de Windows) los botones iban uno por renglón. Hasta ahí,
                  bajan a la celda del vehículo. */}
              <TH className="hidden xl:table-cell">Ingreso</TH>
              <TH className="hidden xl:table-cell">Salida</TH>
              {/* El ancho, solo para quien tiene botones: a quien consulta le dejaba una columna vacía, y a quien solo enlaza le basta el de su botón. */}
              <TH className={`text-right ${registra ? 'md:w-96' : enlaza && porEnlazar.length > 0 ? 'md:w-48' : ''}`}>
                <span className="sr-only">Acciones</span>
              </TH>
            </tr>
          </TablaCabecera>
          <tbody>
            {registros.length === 0 ? (
              filtrando ? (
                <SinDatos
                  titulo="Ningún vehículo con ese filtro"
                  descripcion={
                    vista === 'en_planta'
                      ? 'Cambia la búsqueda, la fecha o el motivo arriba, o mira el historial, donde están también los que ya salieron.'
                      : 'Cambia la búsqueda, la fecha, el motivo o la salida arriba.'
                  }
                />
              ) : (
                <SinDatos
                  titulo={vista === 'en_planta' ? 'No hay vehículos en la planta' : 'Todavía no hay ingresos registrados'}
                  descripcion={registra ? 'Cuando entre uno, anótalo con «Registrar ingreso».' : 'El área de Requerimientos registra cada ingreso.'}
                />
              )
            ) : (
              registros.map((r, i) => (
                <FilaVehiculo
                  key={r.id}
                  registro={r}
                  quien={quien?.get(r.id)}
                  registra={registra}
                  codigosParaEnlazar={enlaza && paraEnlazar ? paraEnlazar : null}
                  cuentaId={perfil.id}
                  estado={estados.get(r.id)}
                  dias={dias?.[i] ?? null}
                />
              ))
            )}
          </tbody>
        </Tabla>
      </Tarjeta>

      <ReportePorPeriodo
        key={`${rango?.periodo ?? ''}|${rango?.fecha ?? ''}`}
        periodoInicial={rango?.periodo}
        fechaInicial={rango?.fecha}
        ruta={`${RUTA}/reporte`}
        hoy={hoy}
        filtros={{
          vista,
          ...(filtros.q ? { q: filtros.q } : {}),
          ...(filtros.motivo ? { motivo: filtros.motivo } : {}),
          ...(filtros.salida ? { salida: filtros.salida } : {}),
        }}
        detalle={detalle ? `con el filtro de la lista: ${detalle}` : null}
        que={
          vista === 'en_planta'
            ? 'los vehículos que siguen en planta y entraron en el periodo elegido, con su cliente, RUC o DNI, motivo y fotos,'
            : 'los vehículos que entraron, con su cliente, RUC o DNI, motivo, salida y fotos,'
        }
      />
      </div>
    </>
  )
}

function FilaVehiculo({
  registro: r,
  quien,
  registra,
  codigosParaEnlazar,
  cuentaId,
  estado,
  dias,
}: {
  registro: RegistroVehiculo
  /** El cliente registrado de su unidad u OT; sin él, la empresa que se escribió al entrar. */
  quien: DeQuienEsElVehiculo | undefined
  registra: boolean
  /** Para Administración, los códigos con su OT con que enlaza el ingreso «OT por enlazar»; `null` si no enlaza. */
  codigosParaEnlazar: CodigoParaIngreso[] | null
  cuentaId: string
  estado: EstadoDeSalida | undefined
  /** Los días que lleva en planta, si sigue adentro; `null` si salió o no se pudieron contar. */
  dias: number | null
}) {
  const motivo = MOTIVO_VEHICULO[r.motivo]
  const placa = r.placa ? placaConGuion(r.placa) : null
  const nombre = placa ?? r.chasis ?? r.codigo_interno ?? 'vehículo'
  const anulado = r.anulado_en !== null
  const esperaSuOt = r.ot_por_enlazar && !r.salida_en && !anulado
  // A quien registra, siempre: su «Marcar salida» apagado la cita. A quien consulta, solo si es una
  // excepción: con el trabajo a medias repetía el avance en todas las filas.
  const bloqueo = estado?.falta_para_salir && (registra || r.ot_por_enlazar || loQueDetieneLaSalida(estado)) ? estado.falta_para_salir : null
  return (
    // El id lo abre el pendiente de Administración (`rutaDelDocumento`, VEHICULO).
    <TR id={`vehiculo-${r.id}`} data-fila-de={r.id} className={`scroll-mt-24 target:bg-aviso-suave ${anulado ? 'opacity-60' : ''}`}>
      <TD className="align-top">
        <Link href={`/vehiculos/${r.id}`} className="tabular inline-flex min-h-11 items-center font-semibold text-acento hover:underline sm:min-h-0 sm:pointer-coarse:min-h-11">
          {placa ?? (r.chasis ? `Chasis ${r.chasis}` : r.codigo_interno)}
        </Link>
        {r.placa && r.chasis && <p className="tabular hidden text-xs text-texto-suave sm:block">Chasis {r.chasis}</p>}
        {r.codigo_interno && (r.placa || r.chasis) && <p className="tabular text-xs text-texto-suave">{/^OT /.test(r.codigo_interno) ? r.codigo_interno : `Código ${r.codigo_interno}`}</p>}
        <p className="text-xs text-texto">
          {r.unidad}
          {quien?.tipo_vehiculo && ` · ${tipoDeVehiculo(quien.tipo_vehiculo)}`}
        </p>
        <p className="text-xs text-texto" data-cliente-vehiculo>
          {clienteDelIngreso(r, quien)}
          {quien?.documento && <span className="tabular text-texto-suave"> · {quien.tipo_documento ?? 'Doc.'} {quien.documento}</span>}
        </p>
        {(r.fotos_ingreso > 0 || r.fotos_salida > 0) && (
          <Link href={`/vehiculos/${r.id}`} className="mt-1 inline-flex items-center gap-1 text-xs text-texto-suave hover:text-texto">
            <Camera aria-hidden className="size-3.5" />
            {[
              r.fotos_ingreso > 0 && `${r.fotos_ingreso} al entrar`,
              r.fotos_salida > 0 && `${r.fotos_salida} al salir`,
            ]
              .filter(Boolean)
              .join(' · ')}
          </Link>
        )}
        {r.motivo_anulacion && <p className="mt-1 text-xs text-peligro">Anulado: {r.motivo_anulacion}</p>}
        {/* En el teléfono y hasta 1279 px, el ingreso y la salida van aquí: la
            tabla no se desliza de costado. Lo mismo que sus columnas. */}
        <div className="mt-1 space-y-1 xl:hidden">
          <p className="tabular text-xs text-texto-suave">
            <span className="md:hidden">{motivo?.etiqueta ?? r.motivo} · </span>
            Entró {fechaHora(r.ingreso_en)}
            {/* En el teléfono, quién lo registró se lee en su ficha. */}
            {r.ingreso_puesto && <span className="hidden sm:inline"> · lo registró {r.ingreso_puesto}</span>}
          </p>
          {r.observacion_ingreso && <p className="text-xs text-texto-suave">{r.observacion_ingreso}</p>}
          <Situacion registro={r} estado={estado} dias={dias} />
          {r.salida_en && r.salida_puesto && <p className="hidden text-xs text-texto-suave sm:block">Su salida la registró {r.salida_puesto}</p>}
          {r.salida_en && r.observacion_salida && <p className="text-xs text-texto-suave">{r.observacion_salida}</p>}
          {bloqueo && (
            <p className="max-w-sm text-xs text-texto-suave" data-bloqueo-salida>
              {bloqueo}
            </p>
          )}
        </div>
      </TD>
      <TD className="hidden align-top md:table-cell">
        {motivo ? <Insignia tono={motivo.tono}>{motivo.etiqueta}</Insignia> : r.motivo}
      </TD>
      <TD className="hidden align-top xl:table-cell">
        <p className="tabular text-xs text-texto whitespace-nowrap">{fechaHora(r.ingreso_en)}</p>
        {r.ingreso_puesto && <p className="text-xs whitespace-nowrap text-texto-suave" data-registro-ingreso>Lo registró {r.ingreso_puesto}</p>}
        {r.observacion_ingreso && <p className="mt-1 max-w-xs text-xs text-texto-suave">{r.observacion_ingreso}</p>}
      </TD>
      <TD className="hidden align-top xl:table-cell">
        {r.salida_en ? (
          <>
            <p className="tabular text-xs text-texto whitespace-nowrap">{fechaHora(r.salida_en)}</p>
            {r.salida_puesto && <p className="text-xs whitespace-nowrap text-texto-suave" data-registro-salida>La registró {r.salida_puesto}</p>}
            <p className="text-xs text-texto-suave">{textoEstuvo(diasEntre(diaLima(r.ingreso_en), diaLima(r.salida_en)))}</p>
            {r.observacion_salida && <p className="mt-1 max-w-xs text-xs text-texto-suave">{r.observacion_salida}</p>}
          </>
        ) : (
          <>
            <Situacion registro={r} estado={estado} dias={dias} />
            {/* Lo que le falta va junto a su estado; el «Marcar salida» apagado lo cita por su id. */}
            {bloqueo && (
              <p id={`veh-bloqueo-${r.id}`} className="mt-1 max-w-sm text-xs text-texto-suave" data-bloqueo-salida>
                {bloqueo}
              </p>
            )}
          </>
        )}
      </TD>
      <TD className="align-top">
        {((registra && !r.salida_en && !anulado) || (esperaSuOt && codigosParaEnlazar)) && (
          <AccionesDeFila>
            {esperaSuOt && codigosParaEnlazar && (
              <EnlazarConSuOt id={r.id} nombre={nombre} placa={placa} chasis={r.chasis} codigos={codigosParaEnlazar} />
            )}
            {registra && !r.salida_en && !anulado && (
            <ControlesVehiculo
              id={r.id}
              nombre={nombre}
              cuentaId={cuentaId}
              bloqueoSalida={estado?.falta_para_salir ?? null}
              // Al arenado sale solo el de una unidad del padrón: la base lo exige (20261020168000).
              alArenado={Boolean(estado?.exige) && r.unidad_id !== null}
              vuelveDelArenado={conQueVuelveDelArenado(r.motivo, r.codigo_interno)}
            />
            )}
          </AccionesDeFila>
        )}
      </TD>
    </TR>
  )
}

/**
 * En planta, salió o anulado; del que sigue adentro, cuántos días lleva y si ya
 * puede salir; y del que espera para salir, el avance de su código o su OT.
 * Lo que falta lo dice la base (`vehiculos_estado_de_salida`): aquí solo se muestra.
 */
function Situacion({ registro: r, estado, dias }: { registro: RegistroVehiculo; estado: EstadoDeSalida | undefined; dias: number | null }) {
  if (r.anulado_en) return <Insignia tono="peligro">Anulado</Insignia>
  if (r.salida_en)
    return (
      <div className="flex flex-wrap items-center gap-1">
        <Insignia tono="neutro">
          {r.sale_al_arenado ? 'Salió al arenado' : 'Salió'} {fechaHora(r.salida_en)}
        </Insignia>
        {/* Hasta 1279 px no hay columna de salida: aquí va cuánto estuvo. */}
        <span className="text-xs text-texto-suave xl:hidden">{textoEstuvo(diasEntre(diaLima(r.ingreso_en), diaLima(r.salida_en)))}</span>
      </div>
    )
  const detiene = estado?.exige && !r.ot_por_enlazar ? loQueDetieneLaSalida(estado) : ''
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
      {/* Los días y cómo va, sin color: así están todos. El color queda para la excepción:
          verde si ya puede salir, ámbar si terminó y espera algo más o no tiene su OT. */}
      <p className="tabular text-xs text-texto-suave">
        <Clock aria-hidden className="mr-1 inline size-3 align-[-2px]" />
        {dias != null ? (
          <span className="font-medium text-texto" data-dias-en-planta={dias}>
            {textoEnPlanta(dias)}
          </span>
        ) : (
          <span className="font-medium text-texto">En planta</span>
        )}
        {/* La salida que da su OT y no el avance: la garantía y el mantenimiento, la OT anulada
            y la de un código sin etapas que Administración dio por terminada. */}
        {estado?.exige && estado.garantia_ot && (
          <span data-garantia-salida={estado.garantia_estado ?? ''}>
            {' · '}
            {comoVaLaOtDelVehiculo(r.motivo, estado.garantia_estado).corto} {estado.garantia_ot} ·{' '}
            {comoVaLaOtDelVehiculo(r.motivo, estado.garantia_estado).situacion}
          </span>
        )}
        {estado?.exige && !estado.garantia_ot && !r.ot_por_enlazar && (
          <>
            {' · '}
            <span data-avance-salida={estado.avance ?? 0}>Avance {estado.avance ?? 0} %</span>
          </>
        )}
      </p>
      {estado?.exige && !estado.falta_para_salir && (
        <Insignia tono="exito" data-puede-salir>
          Puede salir
        </Insignia>
      )}
      {/* Por enlazar, eso es lo que falta: su OT, y la da Administración (regla 14). */}
      {r.ot_por_enlazar && (
        <Insignia tono="aviso" data-ot-por-enlazar>
          OT por enlazar
        </Insignia>
      )}
      {detiene && (
        <Insignia tono="aviso" data-falta-para-salir>
          {detiene.charAt(0).toUpperCase() + detiene.slice(1)}
        </Insignia>
      )}
    </div>
  )
}
