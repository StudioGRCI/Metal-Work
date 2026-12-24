import { ChevronLeft, ChevronRight, Landmark } from 'lucide-react'
import Link from 'next/link'

import { DelDocumento } from '@/components/estructura/del-documento'
import { EncabezadoPagina } from '@/components/estructura/encabezado-pagina'
import { IrALaTarjetaDelAviso } from '@/components/estructura/ir-a-la-tarjeta-del-aviso'
import { BASE_BOTON, Boton, TAMANOS, VARIANTES, type Tamano, type Variante } from '@/components/ui/boton'
import { Entrada } from '@/components/ui/campos'
import { EnlaceBoton } from '@/components/ui/enlace-boton'
import { Insignia } from '@/components/ui/etiqueta-estado'
import { SeccionDesplegable } from '@/components/ui/seccion-desplegable'
import { Tabla, TablaCabecera, TD, TH, TR } from '@/components/ui/tabla'
import { Tarjeta, TarjetaCabecera, TarjetaCuerpo } from '@/components/ui/tarjeta'
import { cajaDelDia, type CajaDelDia, type CierreReabierto, type CuentaDelDia, type MovimientoDelDia } from '@/lib/datos/caja'
import { consolidado, detalleDeCuenta, enlaceCaptura, sumaEnLaCaja, esExtorno, estadoDelDia, monedaDeCuenta, ORIGEN_MOVIMIENTO } from '@/lib/dominio/caja'
import { fecha, fechaHora, fechaLarga, hoyLima, moneda, numero, sumarDias } from '@/lib/format'
import { exigirPermiso, puede } from '@/lib/sesion'
import { cn } from '@/lib/utils'

import { AnularMovimiento, CerrarDia, EditarCuenta, EnviosDeLaCaja, ReabrirDia, RegistrarMovimiento, Transferir, type CuentaElegible } from './formularios'

export const metadata = { title: 'Caja diaria' }

const RUTA = '/tesoreria/caja-diaria'
/** Antes de esto no hay caja que mirar, y el año 0000 que acepta JavaScript la base no lo acepta. */
const PRIMER_DIA = '2020-01-01'
const enlaceDia = (dia: string, hoy: string, cuenta?: string) =>
  `${dia === hoy ? RUTA : `${RUTA}?fecha=${dia}`}${cuenta ? `#cuenta-${cuenta}` : ''}`

/** El día de la URL, si es uno de verdad y no es futuro. «2026-02-30» no lo es: Date lo pasaría al 2 de marzo y la base lo rechaza. */
function diaPedido(texto: string | string[] | undefined, hoy: string) {
  const d = typeof texto === 'string' ? texto : ''
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || d > hoy || d < PRIMER_DIA) return hoy
  const leido = new Date(`${d}T12:00:00Z`)
  return Number.isNaN(leido.getTime()) || leido.toISOString().slice(0, 10) !== d ? hoy : d
}

/**
 * La caja diaria de Tesorería, como su libro ESTADO DE CAJA DIARIA (migración
 * 20261017200000): un día a la vez, cada cuenta con su saldo inicial, lo que
 * salió y lo que entró, su saldo final y el cierre contra el estado de cuenta,
 * y arriba el consolidado de todas. Tesorería registra a mano lo que no pasa
 * por el sistema; cada pago y cobro del sistema deja el suyo en la cuenta que
 * se eligió al registrarlo (migración 20261019100000), y se anula anulando ese
 * pago. Gerencia la consulta sin registrar, cerrar ni corregir cuentas
 * (`tesoreria.ver_caja`, migración 20261126310000).
 */
export default async function PaginaCajaDiaria({ searchParams }: PageProps<'/tesoreria/caja-diaria'>) {
  const perfil = await exigirPermiso(['tesoreria.caja', 'tesoreria.ver_caja'])
  // Quien solo consulta no registra, no transfiere, no cierra ni corrige cuentas.
  const lleva = puede(perfil, 'tesoreria.caja')
  const hoy = hoyLima()
  const dia = diaPedido((await searchParams).fecha, hoy)
  const caja = await cajaDelDia(dia, { conCodigos: lleva, conSueldos: puede(perfil, 'tesoreria.registrar_pagos') })

  // Una cuenta desactivada sigue a la vista mientras tenga saldo, o el consolidado bajaría sin que nadie moviera la plata.
  const visibles = caja.cuentas.filter((c) => c.activa || c.movimientos > 0 || c.cierre_id || (c.saldo_final ?? 0) !== 0)
  // Las que suman en el consolidado: el mismo criterio que la cifra del Dashboard.
  const empezadas = caja.cuentas.filter((c) => sumaEnLaCaja(c, dia))
  // A las que hoy se les puede registrar: activas, ya empezadas y con el día abierto.
  const abiertas: CuentaElegible[] = empezadas
    .filter((c) => lleva && c.activa && !c.cierre_id && !(c.ultimo_cierre && dia <= c.ultimo_cierre))
    .map((c) => ({ id: c.id, nombre: c.nombre, moneda: c.moneda, tipo: c.tipo }))
  const pendientes = caja.cuentas.filter((c) => c.primer_dia_sin_cerrar && c.primer_dia_sin_cerrar < hoy)
  const total = consolidado(empezadas, caja.cambioCompra)
  const movimientosDe = (id: string) => caja.movimientos.filter((m) => m.caja_id === id)
  const reabiertosDe = (id: string) => caja.reabiertos.filter((k) => k.caja_id === id)
  const bancosSinCaptura = caja.cuentas.filter((c) => c.activa && c.tipo === 'BANCO' && !c.apertura_ruta).length

  return (
    <EnviosDeLaCaja>
      <EncabezadoPagina
        titulo="Caja diaria"
        ayuda="El saldo de cada cuenta día por día, como el estado de caja: lo que salió, lo que entró y el cierre contra el estado de cuenta del banco. Los pagos y cobros del sistema entran solos, también los gastos del mes y los de los activos."
        acciones={<SelectorDeDia dia={dia} hoy={hoy} />}
      />

      {caja.cuentas.length === 0 ? (
        <Tarjeta>
          <TarjetaCuerpo className="flex flex-col items-center py-10 text-center">
            <span className="rounded-full bg-acento-suave p-3 text-acento">
              <Landmark aria-hidden className="size-5" />
            </span>
            <p className="mt-3 text-sm font-semibold text-texto">Todavía no hay cuentas en la caja</p>
            <p className="mt-1 mb-4 max-w-lg text-sm text-texto-suave">
              {lleva
                ? 'Da de alta cada cuenta como está en el estado de caja —cada banco en soles y en dólares, y la caja chica si la llevas aquí— con el saldo con el que empieza.'
                : 'Las da de alta Tesorería, cada una con el saldo con el que empieza.'}
            </p>
            {lleva && <EditarCuenta hoy={hoy} primera />}
          </TarjetaCuerpo>
        </Tarjeta>
      ) : (
        // Lo de cada día se vuelve a montar con otro día: lo escrito para el A no
        // pasa al B, y cada formulario dice de cuál día es (X1, cuadragésima quinta pasada).
        <DelDocumento documento={`caja:${dia}`}>
          {pendientes.length > 0 && (
            <div role="status" className="mb-5 rounded-[var(--radius-base)] border border-aviso bg-aviso-suave p-3 text-sm text-texto">
              <p className="font-medium">Días sin cerrar</p>
              <ul className="mt-1 space-y-0.5">
                {pendientes.map((c) => (
                  <li key={c.id}>
                    {c.nombre} tiene movimientos sin cerrar desde el{' '}
                    <Link href={enlaceDia(c.primer_dia_sin_cerrar!, hoy, c.id)} className="inline-flex min-h-11 items-center font-medium text-acento hover:underline sm:min-h-0">
                      {fecha(c.primer_dia_sin_cerrar)}
                    </Link>
                    .
                  </li>
                ))}
              </ul>
            </div>
          )}

          <Tarjeta className="mb-5">
            <TarjetaCabecera
              titulo={`Saldos del ${fechaLarga(dia)}`}
              ayuda="Cada cuenta en su moneda. El saldo final de un día es el inicial del siguiente."
              acciones={
                <>
                  {abiertas.length > 0 && (
                    <>
                      <Transferir cuentas={abiertas} dia={dia} />
                      <RegistrarMovimiento cuentas={abiertas} dia={dia} codigos={caja.codigos} />
                    </>
                  )}
                  {/* Para consultar, al final: la historia de los días cerrados (plan 11.3). */}
                  <EnlaceBoton href="/tesoreria/caja-diaria/cierres" variante="contorno" tamano="sm">
                    Días cerrados
                  </EnlaceBoton>
                </>
              }
            />
            <Tabla>
              <TablaCabecera>
                {/* En el teléfono quedan la cuenta, con su estado debajo, y el saldo final, con la diferencia debajo: lo demás está en el bloque de cada cuenta. */}
                <TR>
                  <TH>Cuenta</TH>
                  <TH className="hidden text-right sm:table-cell">Saldo inicial</TH>
                  <TH className="hidden text-right sm:table-cell">Egresos</TH>
                  <TH className="hidden text-right sm:table-cell">Ingresos</TH>
                  <TH className="text-right">Saldo final</TH>
                  {/* Lo del banco, la diferencia y el estado del día esperan a 1400 px
                      (entrega 6 del plan de orden y diseño): con las ocho columnas, a
                      1024 la cuenta quedaba en 60 px, una palabra por renglón, y cada
                      fila medía 147 px; y a 1280, con saldos de seis cifras, las seis
                      columnas de dinero no caben. Hasta ahí van bajo el saldo final y
                      bajo la cuenta. */}
                  <TH className="hidden text-right min-[1400px]:table-cell">Según el banco</TH>
                  <TH className="hidden text-right min-[1400px]:table-cell">Diferencia</TH>
                  <TH className="hidden min-[1400px]:table-cell">Día</TH>
                </TR>
              </TablaCabecera>
              <tbody>
                {visibles.map((c) => (
                  <FilaDeSaldo key={c.id} cuenta={c} dia={dia} hoy={hoy} />
                ))}
              </tbody>
            </Tabla>
            <TarjetaCuerpo className="flex flex-wrap gap-x-6 gap-y-1 border-t border-borde text-sm">
              <span className="text-texto-suave">
                En soles <span className="tabular font-semibold text-texto">{moneda(total.soles, 'PEN')}</span>
              </span>
              <span className="text-texto-suave">
                En dólares <span className="tabular font-semibold text-texto">{moneda(total.dolares, 'USD')}</span>
              </span>
              {total.totalEnSoles !== null ? (
                <span className="text-texto-suave">
                  Todo en soles <span className="tabular font-semibold text-texto">{moneda(total.totalEnSoles, 'PEN')}</span>
                  {caja.cambioCompra && <span className="text-xs"> · dólar a {numero(caja.cambioCompra, 3)}, compra</span>}
                </span>
              ) : (
                // Lo registra Contabilidad (migración 20261020174600): Tesorería ya no abre esa pantalla.
                <span className="text-aviso">Falta el tipo de cambio del {fecha(dia)} para pasar los dólares a soles: lo registran Contabilidad o Administración.</span>
              )}
            </TarjetaCuerpo>
          </Tarjeta>

          <div className="space-y-5">
            {empezadas.map((c) => (
              <BloqueDeCuenta
                key={c.id}
                cuenta={c}
                dia={dia}
                hoy={hoy}
                movimientos={movimientosDe(c.id)}
                reabiertos={reabiertosDe(c.id)}
                abiertas={abiertas}
                codigos={caja.codigos}
                lleva={lleva}
              />
            ))}
          </div>
          {/* Desde el aviso de un cobro o de los días cerrados: sin esto, la página llegaba por partes y se quedaba arriba. */}
          <IrALaTarjetaDelAviso />
        </DelDocumento>
      )}

      {caja.cuentas.length > 0 && (
        <SeccionDesplegable
          className="mt-5"
          titulo="Cuentas de Tesorería"
          // Lo que cambia, a la vista; que una cuenta no se borra sino que se desactiva lo dice su ventana.
          // Un banco sin la captura de su saldo pide atención: la sección se abre sola y muestra su aviso.
          // Solo a quien la puede adjuntar: a Gerencia, que consulta, no le pide nada.
          abierta={lleva && bancosSinCaptura > 0}
          descripcion={[
            cuantas(caja.cuentas.filter((c) => c.activa).length, 'activa', 'activas'),
            cuantas(caja.cuentas.filter((c) => !c.activa).length, 'desactivada', 'desactivadas'),
            cuantas(bancosSinCaptura, 'sin la captura del saldo', 'sin la captura del saldo'),
          ]
            .filter(Boolean)
            .join(' · ')}
        >
          <ul className="divide-y divide-borde">
            {caja.cuentas.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="min-w-0">
                  <span className="block text-sm font-medium text-texto">
                    {c.nombre} {!c.activa && <Insignia>Desactivada</Insignia>}
                  </span>
                  <span className="block text-xs text-texto-suave">
                    {detalleDeCuenta(c)} · empezó el {fecha(c.fecha_inicio)} con {moneda(c.saldo_alta, monedaDeCuenta(c.moneda))}
                  </span>
                  {/* El respaldo de ese saldo: la captura del aplicativo (migración 20261020174500). */}
                  {c.apertura_ruta ? (
                    <a
                      href={enlaceCaptura(c.id)}
                      target="_blank"
                      rel="noopener"
                      className="inline-flex min-h-11 items-center text-xs font-medium text-acento underline underline-offset-2 sm:min-h-0"
                      data-visor-nombre={`${c.tipo === 'BANCO' ? 'Captura del saldo' : 'Foto del conteo'} · ${c.nombre}`}
                      data-captura-saldo={c.nombre}
                    >
                      {c.tipo === 'BANCO' ? 'Ver la captura del saldo' : 'Ver la foto del conteo'}
                    </a>
                  ) : c.tipo === 'BANCO' ? (
                    <span className="block text-xs text-aviso" data-sin-captura={c.nombre}>
                      {lleva ? 'Sin la captura del saldo: adjúntala con «Corregir».' : 'Sin la captura del saldo: la adjunta Tesorería.'}
                    </span>
                  ) : null}
                </span>
                {lleva && (
                <EditarCuenta
                  cuenta={{
                    id: c.id,
                    nombre: c.nombre,
                    tipo: c.tipo,
                    banco: c.banco,
                    moneda: c.moneda,
                    saldo_inicial: c.saldo_alta,
                    fecha_inicio: c.fecha_inicio,
                    activa: c.activa,
                    con_movimientos: c.con_movimientos,
                    apertura_ruta: c.apertura_ruta,
                  }}
                  hoy={hoy}
                />
                )}
              </li>
            ))}
          </ul>
          {lleva && (
            <div className="mt-3">
              <EditarCuenta hoy={hoy} />
            </div>
          )}
        </SeccionDesplegable>
      )}
    </EnviosDeLaCaja>
  )
}

/** «3 activas», «1 desactivada»; nada si no hay ninguna. */
const cuantas = (n: number, una: string, varias: string) => (n === 0 ? null : `${n} ${n === 1 ? una : varias}`)

/**
 * El sitio de un mando del selector que en este día no va: se guarda sin verse
 * ni recibir el cursor, con las mismas medidas que el mando.
 */
function Reservado({ variante, tamano, className, children }: { variante: Variante; tamano: Tamano; className?: string; children?: string }) {
  return (
    <span aria-hidden className={cn(BASE_BOTON, VARIANTES[variante], TAMANOS[tamano], 'invisible', className)}>
      {children}
    </span>
  )
}

function SelectorDeDia({ dia, hoy }: { dia: string; hoy: string }) {
  const siguiente = sumarDias(dia, 1)
  // Cada mando guarda su sitio aunque ese día no vaya: a lo ancho el selector
  // va pegado a la derecha del encabezado, y «Día siguiente» y «Hoy», que en
  // hoy no están, al aparecer corrían la flecha cien píxeles; el segundo clic
  // en «Día anterior» caía en la fecha (D3 de diseño, cuadragésima séptima
  // pasada). A medio ancho, además, bajaba el selector a otro renglón.
  return (
    <form method="get" action={RUTA} className="flex flex-wrap items-center gap-2">
      {dia > PRIMER_DIA ? (
        <EnlaceBoton href={enlaceDia(sumarDias(dia, -1), hoy)} variante="contorno" tamano="icono" aria-label="Día anterior">
          <ChevronLeft aria-hidden className="size-4" />
        </EnlaceBoton>
      ) : (
        <Reservado variante="contorno" tamano="icono" />
      )}
      <label htmlFor="caja-dia" className="sr-only">
        Día de la caja
      </label>
      {/* Uno por día: las flechas cambian solo la búsqueda y Next deja montada la
          pantalla; sin control, se quedaba con el día escrito a mano o con el de
          la entrada, debajo de los saldos de otro (H3 de diseño, cuadragésima
          sexta pasada). La key va aquí y no en el formulario: el foco sigue en
          la flecha. */}
      <Entrada key={dia} id="caja-dia" type="date" name="fecha" defaultValue={dia} min={PRIMER_DIA} max={hoy} className="w-auto" />
      <Boton type="submit" variante="secundario" tamano="sm">
        Ver
      </Boton>
      {/* Los sitios de «Día siguiente» y de «Hoy» se guardan desde 400 px. Más
          angosto, el selector va solo en su renglón en hoy y en otro día, y la
          flecha no se mueve: guardados, bajaban solos a un renglón vacío bajo
          el selector, «Hoy» en un teléfono de 360 o 375 (D1 de diseño,
          cuadragésima octava pasada) y «Día siguiente» por debajo de unos 330,
          con zoom o letra grande (D1' de diseño y R23 de realización,
          cuadragésima novena). Más ancho sí: entre 470 y 640 px el de hoy
          cabría junto al título sin ellos, y bajaría al salir de hoy. */}
      {siguiente <= hoy ? (
        <EnlaceBoton href={enlaceDia(siguiente, hoy)} variante="contorno" tamano="icono" aria-label="Día siguiente">
          <ChevronRight aria-hidden className="size-4" />
        </EnlaceBoton>
      ) : (
        <Reservado variante="contorno" tamano="icono" className="max-[25rem]:hidden" />
      )}
      {dia !== hoy ? (
        <EnlaceBoton href={RUTA} variante="fantasma" tamano="sm">
          Hoy
        </EnlaceBoton>
      ) : (
        <Reservado variante="fantasma" tamano="sm" className="max-[25rem]:hidden">
          Hoy
        </Reservado>
      )}
    </form>
  )
}

function FilaDeSaldo({ cuenta: c, dia, hoy }: { cuenta: CuentaDelDia; dia: string; hoy: string }) {
  const m = monedaDeCuenta(c.moneda)
  const estado = estadoDelDia(c, dia, hoy)
  const empezada = dia >= c.fecha_inicio
  return (
    <TR>
      <TD>
        {empezada ? (
          <a href={`#cuenta-${c.id}`} className="inline-flex min-h-11 items-center font-medium text-texto hover:text-acento hover:underline sm:min-h-0">
            {c.nombre}
          </a>
        ) : (
          <span className="font-medium text-texto">{c.nombre}</span>
        )}
        <span className="block text-xs text-texto-suave">
          {detalleDeCuenta(c)}
          {!c.activa && ' · desactivada'}
        </span>
        <span className="mt-1 block min-[1400px]:hidden">
          <Insignia tono={estado.tono}>{estado.etiqueta}</Insignia>
        </span>
      </TD>
      {empezada ? (
        <>
          <TD className="tabular hidden text-right whitespace-nowrap sm:table-cell">{moneda(c.saldo_inicial, m)}</TD>
          <TD className="tabular hidden text-right whitespace-nowrap sm:table-cell">{c.egresos > 0 ? moneda(c.egresos, m) : '—'}</TD>
          <TD className="tabular hidden text-right whitespace-nowrap sm:table-cell">{c.ingresos > 0 ? moneda(c.ingresos, m) : '—'}</TD>
          <TD className="tabular text-right">
            <span className={`font-semibold whitespace-nowrap ${(c.saldo_final ?? 0) < 0 ? 'text-peligro' : ''}`}>{moneda(c.saldo_final, m)}</span>
            {/* Lo que dice el banco no salía en el teléfono: va aquí hasta que cabe su columna.
                Solo el monto va entero: la línea de un tirón ensanchaba la columna 53 px a 390
                y partía el nombre de la cuenta. Dice lo mismo que las dos columnas: el monto o
                que no hay captura, y la diferencia o que cuadra. */}
            <span className="block text-xs font-normal text-texto-suave min-[1400px]:hidden" data-segun-el-banco>
              {c.saldo_banco !== null ? (
                <>
                  Según el banco <span className="whitespace-nowrap">{moneda(c.saldo_banco, m)}</span>
                </>
              ) : (
                'Sin captura del banco'
              )}
            </span>
            {c.diferencia !== null && (
              <span className={`block text-xs font-normal min-[1400px]:hidden ${c.diferencia ? 'text-aviso' : 'text-texto-suave'}`} data-diferencia-en-fila>
                {c.diferencia ? (
                  <>
                    Diferencia <span className="whitespace-nowrap">{moneda(c.diferencia, m)}</span>
                  </>
                ) : (
                  'Cuadra con el banco'
                )}
              </span>
            )}
          </TD>
          <TD className="tabular hidden text-right whitespace-nowrap min-[1400px]:table-cell">{c.saldo_banco !== null ? moneda(c.saldo_banco, m) : '—'}</TD>
          <TD className={`tabular hidden text-right whitespace-nowrap min-[1400px]:table-cell ${c.diferencia ? 'text-aviso' : ''}`}>{c.diferencia !== null ? moneda(c.diferencia, m) : '—'}</TD>
        </>
      ) : (
        <TD colSpan={6} className="text-xs text-texto-suave">
          Empieza el {fecha(c.fecha_inicio)}.
        </TD>
      )}
      <TD className="hidden min-[1400px]:table-cell">
        <Insignia tono={estado.tono}>{estado.etiqueta}</Insignia>
      </TD>
    </TR>
  )
}

function BloqueDeCuenta({ cuenta: c, dia, hoy, movimientos, reabiertos, abiertas, codigos, lleva }: {
  cuenta: CuentaDelDia
  dia: string
  hoy: string
  movimientos: MovimientoDelDia[]
  reabiertos: CierreReabierto[]
  abiertas: CuentaElegible[]
  codigos: CajaDelDia['codigos']
  /** Lleva la caja (`tesoreria.caja`); sin él, la cuenta se consulta sin cerrar ni reabrir. */
  lleva: boolean
}) {
  const m = monedaDeCuenta(c.moneda)
  const estado = estadoDelDia(c, dia, hoy)
  const abierta = abiertas.some((a) => a.id === c.id)
  // Cerrado sin un cierre propio: el día quedó dentro del cierre de un día posterior.
  const dentroDeOtroCierre = !c.cierre_id && !!c.ultimo_cierre && dia <= c.ultimo_cierre
  const diaSinCerrarAntes = c.primer_dia_sin_cerrar && c.primer_dia_sin_cerrar < dia ? c.primer_dia_sin_cerrar : null
  const puedeCerrar = !c.cierre_id && !dentroDeOtroCierre && !diaSinCerrarAntes
  const cierra = lleva && puedeCerrar
  const yo: CuentaElegible = { id: c.id, nombre: c.nombre, moneda: c.moneda, tipo: c.tipo }

  return (
    <Tarjeta id={`cuenta-${c.id}`} className="scroll-mt-20 outline-none data-del-aviso:border-acento">
      <TarjetaCabecera
        titulo={
          <span className="flex flex-wrap items-center gap-2">
            {c.nombre}
            <Insignia tono={estado.tono}>{estado.etiqueta}</Insignia>
            {!c.activa && <Insignia>Desactivada</Insignia>}
          </span>
        }
        descripcion={`${detalleDeCuenta(c)} · empieza el día con ${moneda(c.saldo_inicial, m)} y termina con ${moneda(c.saldo_final, m)}`}
        ayuda={cierra ? 'Al terminar el día, ciérralo con el saldo que dice el estado de cuenta. Cerrado, el día ya no cambia.' : undefined}
        // Registrar y cerrar, juntos arriba: el cierre iba en un renglón propio al pie, con una frase que se repetía en cada cuenta.
        acciones={
          abierta || cierra ? (
            <>
              {abierta && <RegistrarMovimiento cuentas={abiertas} cuentaId={c.id} dia={dia} codigos={codigos} compacto />}
              {cierra && <CerrarDia cuenta={yo} dia={dia} saldoFinal={c.saldo_final ?? 0} />}
            </>
          ) : undefined
        }
      />
      {movimientos.length === 0 ? (
        <TarjetaCuerpo className="border-t border-borde text-sm text-texto-suave">
          Sin movimientos este día.{abierta ? ' Regístralos con «Registrar».' : ''}
        </TarjetaCuerpo>
      ) : (
        <Tabla>
          {/* Hasta 768 px no caben siete columnas (entre 640 y 767 la tabla se salía 16 px): el código, la operación y quién registró van bajo la descripción, y egreso o ingreso en una sola columna con su signo. */}
          <TablaCabecera>
            <TR>
              <TH>Descripción</TH>
              <TH className="hidden md:table-cell">Código interno</TH>
              <TH className="hidden md:table-cell">N.º operación</TH>
              <TH className="hidden text-right md:table-cell">Egreso</TH>
              <TH className="hidden text-right md:table-cell">Ingreso</TH>
              <TH className="text-right md:hidden">Monto</TH>
              <TH className="hidden md:table-cell">Registró</TH>
              {/* Solo en un día abierto: cerrado, la columna vacía corría los montos al medio. */}
              {abierta && (
                // `relative`: sin él, el texto oculto se posiciona contra la página y la ensancha en el teléfono.
                <TH className="relative">
                  <span className="sr-only">Anular</span>
                </TH>
              )}
            </TR>
          </TablaCabecera>
          <tbody>
            {movimientos.map((mov) => (
              <FilaDeMovimiento key={mov.id} movimiento={mov} moneda={m} cuenta={c.nombre} abierta={abierta} lleva={lleva} />
            ))}
            <tr className="hidden border-t border-borde bg-superficie-2 font-semibold md:table-row">
              <td colSpan={3} className="px-3 py-2 text-right text-xs text-texto-suave uppercase">
                Total del día
              </td>
              <td className="tabular px-3 py-2 text-right">{moneda(c.egresos, m)}</td>
              <td className="tabular px-3 py-2 text-right">{moneda(c.ingresos, m)}</td>
              <td colSpan={abierta ? 2 : 1} />
            </tr>
            <tr className="border-t border-borde bg-superficie-2 md:hidden">
              <td colSpan={abierta ? 3 : 2} className="px-3 py-2 text-xs text-texto-suave">
                <span className="block font-semibold uppercase">Total del día</span>
                <span className="tabular">
                  Salió {moneda(c.egresos, m)} · entró {moneda(c.ingresos, m)}
                </span>
              </td>
            </tr>
          </tbody>
        </Tabla>
      )}

      {/* El pie, solo cuando dice algo: el cierre, por qué todavía no se cierra o lo que se reabrió. */}
      {(!puedeCerrar || reabiertos.length > 0) && (
        <TarjetaCuerpo className="space-y-2 border-t border-borde text-sm">
          {c.cierre_id ? (
            <div className="flex flex-wrap items-start justify-between gap-2">
              <p className="text-texto-suave">
                Cerrado por {c.cerrado_por ?? '—'} el {fechaHora(c.cerrado_en)}; según el estado de cuenta,{' '}
                <span className="tabular font-medium text-texto">{moneda(c.saldo_banco, m)}</span>
                {c.diferencia ? (
                  <span className="text-aviso">
                    {' '}
                    · diferencia de <span className="tabular">{moneda(c.diferencia, m)}</span>
                  </span>
                ) : (
                  <span className="text-exito"> · cuadra</span>
                )}
                {c.observaciones && <span className="block text-texto">{c.observaciones}</span>}
              </p>
              {lleva && c.ultimo_cierre === dia && <ReabrirDia cierreId={c.cierre_id} cuenta={c.nombre} dia={dia} />}
            </div>
          ) : dentroDeOtroCierre ? (
            <p className="text-texto-suave">
              Este día quedó dentro del cierre del{' '}
              <Link href={enlaceDia(c.ultimo_cierre!, hoy, c.id)} className="inline-flex min-h-11 items-center text-acento hover:underline sm:min-h-0">
                {fecha(c.ultimo_cierre)}
              </Link>
              : ya no cambia.
            </p>
          ) : diaSinCerrarAntes ? (
            <p className="text-aviso">
              {lleva ? 'Para cerrar este día, primero cierra el' : 'Antes de cerrar este día falta cerrar el'}{' '}
              <Link href={enlaceDia(diaSinCerrarAntes, hoy, c.id)} className="inline-flex min-h-11 items-center font-medium text-acento hover:underline sm:min-h-0">
                {fecha(diaSinCerrarAntes)}
              </Link>
              .
            </p>
          ) : null}
          {reabiertos.map((k) => (
            <p key={k.id} className="text-xs text-texto-suave">
              <span className="line-through">
                Cierre de {k.cerrado_por ?? '—'} del {fechaHora(k.creado_en)} ({moneda(k.saldo_banco, m)})
              </span>{' '}
              · reabierto por {k.anulado_por ?? '—'} el {fechaHora(k.anulado_en)}: {k.motivo_anulacion}
            </p>
          ))}
        </TarjetaCuerpo>
      )}
    </Tarjeta>
  )
}

/** Cómo se nombra lo que hay que anular antes que lo anotado a mano. */
const loDelDocumento = (origen: string, tipo: MovimientoDelDia['tipo']) =>
  tipo === 'EGRESO' ? 'ese pago' : ['DEVOLUCION_ORDEN_COMPRA', 'REEMBOLSO_NOTA_CREDITO'].includes(origen) ? 'esa devolución' : 'ese cobro'

function FilaDeMovimiento({ movimiento: mov, moneda: m, cuenta, abierta, lleva }: {
  movimiento: MovimientoDelDia
  moneda: 'PEN' | 'USD'
  cuenta: string
  abierta: boolean
  /** Quien solo consulta (Gerencia) no anula: se le dice de dónde viene. */
  lleva: boolean
}) {
  const anulado = !!mov.anulado_en
  const transferencia = mov.origen === 'TRANSFERENCIA'
  // Lo anotado a mano que ya es de un documento se suelta anulando ese pago o ese cobro: la base no lo deja suelto.
  const anulable = !anulado && abierta && (transferencia || (mov.origen === 'MANUAL' && mov.documentos.length === 0))
  const enElTelefono = [mov.codigo_interno, mov.operacion && `Op. ${mov.operacion}`, mov.registrado_por].filter(Boolean).join(' · ')
  const tachado = anulado ? 'line-through' : ''
  // Lo que todavía no es de ningún documento, al céntimo.
  const sinDocumento = mov.documentos.length === 0 ? 0 : Math.round(mov.monto * 100) - mov.documentos.reduce((suma, d) => suma + Math.round(d.monto * 100), 0)
  return (
    <TR className={anulado ? 'text-texto-suave' : undefined}>
      <TD className="max-w-xs">
        <span className={anulado ? 'line-through' : undefined}>{mov.descripcion}</span>
        {transferencia && mov.otra_cuenta && (
          <span className="block text-xs text-texto-suave">
            {mov.tipo === 'EGRESO' ? `Transferencia a ${mov.otra_cuenta}` : `Transferencia de ${mov.otra_cuenta}`}
          </span>
        )}
        {!transferencia && mov.origen !== 'MANUAL' && (
          <span className="block text-xs text-texto-suave">
            {ORIGEN_MOVIMIENTO[mov.origen] ?? mov.origen}
            {esExtorno(mov.origen, mov.tipo) ? (
              ' · extorno de uno anulado, cuyo día ya estaba cerrado'
            ) : (
              !anulado &&
              mov.pantalla && (
                // En su propio renglón: con 44 px para tocarlo, metido en la frase la partía en renglones altos.
                <span className="flex min-h-11 items-center md:block md:min-h-0">
                  {lleva ? 'Se anula en:' : 'Viene de:'}&nbsp;
                  <Link
                    href={mov.pantalla.ruta}
                    className="flex min-h-11 items-center text-acento underline underline-offset-2 md:inline md:min-h-0"
                  >
                    {mov.pantalla.nombre}
                  </Link>
                </span>
              )
            )}
          </span>
        )}
        {/* «Es este que ya anoté»: de qué pago o cobro es, y cuánto si es de varios. */}
        {mov.documentos.map((d) => (
          <span key={d.id} className="block text-xs text-texto-suave" data-documento-de-lo-anotado>
            Es «{d.detalle}»{Math.round(d.monto * 100) < Math.round(mov.monto * 100) && <> · <span className="tabular whitespace-nowrap">{moneda(d.monto, m)}</span></>}
            {d.pantalla && (
              <span className="flex min-h-11 flex-wrap items-center md:block md:min-h-0">
                {lleva && !anulado && abierta ? `Para anularlo aquí, anula antes ${loDelDocumento(d.origen, mov.tipo)} en:` : 'Está en:'}&nbsp;
                <Link href={d.pantalla.ruta} className="flex min-h-11 items-center text-acento underline underline-offset-2 md:inline md:min-h-0">
                  {d.pantalla.nombre}
                </Link>
              </span>
            )}
          </span>
        ))}
        {!anulado && sinDocumento > 0 && (
          <span className="block text-xs text-texto-suave" data-queda-sin-documento>
            Quedan <span className="tabular whitespace-nowrap">{moneda(sinDocumento / 100, m)}</span> sin documento.
          </span>
        )}
        {mov.tipo_cambio && <span className="block text-xs text-texto-suave">Cambio {numero(mov.tipo_cambio, 4)}</span>}
        {anulado && (
          <span className="block text-xs text-peligro">
            Anulado por {mov.anulado_por ?? '—'}: {mov.motivo_anulacion}
          </span>
        )}
        {enElTelefono && <span className="tabular block text-xs text-texto-suave md:hidden">{enElTelefono}</span>}
      </TD>
      <TD className="tabular hidden text-xs md:table-cell">{mov.codigo_interno ?? '—'}</TD>
      <TD className="tabular hidden text-xs md:table-cell">{mov.operacion ?? '—'}</TD>
      <TD className={`tabular hidden text-right whitespace-nowrap md:table-cell ${tachado}`}>{mov.tipo === 'EGRESO' ? moneda(mov.monto, m) : ''}</TD>
      <TD className={`tabular hidden text-right whitespace-nowrap md:table-cell ${tachado}`}>{mov.tipo === 'INGRESO' ? moneda(mov.monto, m) : ''}</TD>
      <TD className="text-right whitespace-nowrap md:hidden" data-monto-telefono>
        <span className={`tabular block ${tachado} ${mov.tipo === 'INGRESO' ? 'text-exito' : ''}`}>
          {mov.tipo === 'EGRESO' ? '−' : '+'}
          {moneda(mov.monto, m)}
        </span>
        <span className="block text-xs text-texto-suave">{mov.tipo === 'EGRESO' ? 'Egreso' : 'Ingreso'}</span>
      </TD>
      <TD className="hidden text-xs text-texto-suave md:table-cell">{mov.registrado_por ?? '—'}</TD>
      {abierta && (
        <TD className="w-12 text-right">
          {anulable && <AnularMovimiento id={mov.id} descripcion={mov.descripcion} monto={moneda(mov.monto, m)} cuenta={cuenta} otraCuenta={transferencia ? mov.otra_cuenta : null} />}
        </TD>
      )}
    </TR>
  )
}
