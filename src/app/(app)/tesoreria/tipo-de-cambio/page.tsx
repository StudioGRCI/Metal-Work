import { DelDocumento } from '@/components/estructura/del-documento'
import { EncabezadoPagina } from '@/components/estructura/encabezado-pagina'
import { EnlaceBoton } from '@/components/ui/enlace-boton'
import { Pliegue } from '@/components/ui/seccion-desplegable'
import { SinDatos, Tabla, TablaCabecera, TD, TH, TR } from '@/components/ui/tabla'
import { Tarjeta, TarjetaCabecera, TarjetaCuerpo } from '@/components/ui/tarjeta'
import { cambiosRegistrados, diasSinCambio } from '@/lib/datos/tipo-de-cambio'
import { diaElegido, loQueLoEspera, type DiaSinCambio } from '@/lib/dominio/tipo-de-cambio'
import { cambioDelDolar, fecha, hoyLima, sumarDias } from '@/lib/format'
import { exigirPermiso, puede } from '@/lib/sesion'

import { FormularioTipoDeCambio } from './formulario'

export const metadata = { title: 'Tipo de cambio' }

const FUENTE: Record<string, string> = { SUNAT: 'SUNAT', SBS: 'SBS', BANCO: 'Banco', OTRO: 'Otra' }

/**
 * El cambio del dólar día por día. Con él, el costo de cada OT suma en soles lo
 * que se compró en dólares, al cambio de la fecha de cada compra. Gerencia lo
 * consulta sin registrar (`tesoreria.ver_tipo_cambio`, migración 20261126310000).
 *
 * Quien lo registra ve además qué días pasados esperan el suyo; «Registrar» deja
 * esa fecha puesta en el formulario (`?fecha=`).
 */
export default async function PaginaTipoDeCambio({ searchParams }: PageProps<'/tesoreria/tipo-de-cambio'>) {
  const perfil = await exigirPermiso(['tesoreria.tipo_cambio', 'tesoreria.ver_tipo_cambio'])
  const registra = puede(perfil, 'tesoreria.tipo_cambio')
  const hoy = hoyLima()
  const pedido = registra ? diaElegido((await searchParams).fecha, hoy) : null
  const elegido = pedido === hoy ? null : pedido
  const dia = elegido ?? hoy
  const [cambios, faltan] = await Promise.all([cambiosRegistrados(), registra ? diasSinCambio() : Promise.resolve([])])
  const delDia = cambios.find((c) => c.fecha === dia)
  const desde = sumarDias(hoy, -60)
  const ultimos = cambios.filter((c) => c.fecha >= desde)
  const anteriores = cambios.filter((c) => c.fecha < desde)
  const loEspera = faltan.find((f) => f.fecha === dia)
  // Ya guardado el que se eligió, el que sigue en la lista; si era el último, el primero que quede.
  const siguiente = elegido && delDia ? (faltan.find((f) => f.fecha > elegido) ?? faltan[0]) : undefined

  return (
    <>
      <EncabezadoPagina
        titulo="Tipo de cambio"
        // Quien consulta no tiene el formulario: el cambio de hoy, o que falta, va arriba.
        descripcion={
          registra
            ? undefined
            : delDia
              ? `Hoy: compra ${cambioDelDolar(delDia.compra)} · venta ${cambioDelDolar(delDia.venta)}.`
              : 'Falta el cambio de hoy: lo registran Contabilidad o Administración.'
        }
        ayuda="El cambio del dólar de cada día, que registran Contabilidad o Administración. El costo de cada OT pasa a soles lo comprado en dólares con el cambio de su fecha, y la caja diaria de Tesorería suma con él sus cuentas en dólares."
      />

      <div className="space-y-5">
        {registra ? (
          <Tarjeta id="registrar-cambio" className="scroll-mt-20">
            <TarjetaCabecera
              titulo={dia === hoy ? (delDia ? 'Cambio de hoy registrado' : 'Registrar el cambio de hoy') : delDia ? `Cambio del ${fecha(dia)} registrado` : `Registrar el cambio del ${fecha(dia)}`}
              descripcion={
                delDia
                  ? `Compra ${cambioDelDolar(delDia.compra)} · venta ${cambioDelDolar(delDia.venta)}`
                  : loEspera
                    ? `Lo espera: ${loQueLoEspera(loEspera)}`
                    : undefined
              }
              ayuda={
                delDia
                  ? 'Si estaba mal, vuelve a guardarlo con la misma fecha y se corrige.'
                  : dia === hoy
                    ? 'Copia el cambio que publica la SUNAT. Si un día no lo tiene (fin de semana, feriado), vale el último de los nueve días anteriores.'
                    : 'Copia el cambio que la SUNAT publicó para ese día. Si no publicó (fin de semana, feriado), copia el último anterior.'
              }
              acciones={
                elegido && (
                  <>
                    {siguiente && (
                      <EnlaceBoton href={hrefDelDia(siguiente.fecha)} variante="contorno" tamano="sm" data-registrar-siguiente="">
                        Registrar el siguiente: {fecha(siguiente.fecha)}
                      </EnlaceBoton>
                    )}
                    <EnlaceBoton href="/tesoreria/tipo-de-cambio" variante="fantasma" tamano="sm">
                      Ir al de hoy
                    </EnlaceBoton>
                  </>
                )
              }
            />
            <TarjetaCuerpo>
              <DelDocumento documento={elegido ?? 'hoy'}>
                <FormularioTipoDeCambio hoy={hoy} elegido={elegido} />
              </DelDocumento>
            </TarjetaCuerpo>
          </Tarjeta>
        ) : null}

        {faltan.length > 0 && <DiasSinCambio dias={faltan} elegido={elegido} />}

        <Tarjeta>
          <TarjetaCabecera titulo="Últimos 60 días" />
          {ultimos.length === 0 ? (
            <TarjetaCuerpo>
              <SinDatos
                compacto
                titulo={cambios.length === 0 ? 'Todavía no hay ningún cambio registrado' : 'Ningún cambio en los últimos 60 días'}
                descripcion={registra ? 'Registra el de hoy con el formulario de arriba.' : 'Lo registran Contabilidad o Administración.'}
              />
            </TarjetaCuerpo>
          ) : (
            <TablaDeCambios cambios={ultimos} />
          )}
          {anteriores.length > 0 && (
            <Pliegue titulo={`Anteriores a esos 60 días (${anteriores.length})`} className="border-t border-borde px-4 pb-1" data-cambios-anteriores="">
              <div className="-mx-4 border-t border-borde">
                <TablaDeCambios cambios={anteriores} />
              </div>
            </Pliegue>
          )}
        </Tarjeta>
      </div>
    </>
  )
}

/** La pantalla con ese día puesto en el formulario, y la vista en él. */
const hrefDelDia = (dia: string) => `/tesoreria/tipo-de-cambio?fecha=${dia}#registrar-cambio`

/** Los días pasados que esperan su cambio, del más antiguo al más reciente: cada uno que se registra puede quitar varios. */
function DiasSinCambio({ dias, elegido }: { dias: DiaSinCambio[]; elegido: string | null }) {
  return (
    <Tarjeta id="dias-sin-cambio" className="scroll-mt-20" data-dias-sin-cambio={dias.length}>
      <TarjetaCabecera
        titulo="Días que esperan su cambio"
        descripcion={
          dias.length === 1
            ? '1 día con documentos en dólares.'
            : `${dias.length} días con documentos en dólares. Empieza por el primero: cada cambio vale también para los nueve días siguientes.`
        }
        ayuda="Sin el cambio de su día, la factura en dólares no entra a Resultados y la unidad no muestra su margen ni cierra su costeo. En los gastos van también los recibos por honorarios, lo que compra un área y los egresos de caja. Al guardar un día salen de la lista ese día y los que caigan en los nueve siguientes."
      />
      <Tabla>
        <TablaCabecera>
          <TR>
            <TH>Fecha</TH>
            <TH>Lo espera</TH>
            <TH>
              <span className="sr-only">Acción</span>
            </TH>
          </TR>
        </TablaCabecera>
        <tbody>
          {dias.map((d) => (
            <TR key={d.fecha} data-dia={d.fecha} aria-current={d.fecha === elegido || undefined} className={d.fecha === elegido ? 'bg-acento-suave' : undefined}>
              <TD className="tabular whitespace-nowrap">{fecha(d.fecha)}</TD>
              <TD className="text-texto-suave">{loQueLoEspera(d)}</TD>
              <TD className="text-right">
                <EnlaceBoton
                  href={hrefDelDia(d.fecha)}
                  variante="contorno"
                  tamano="sm"
                  aria-label={`Registrar el cambio del ${fecha(d.fecha)}`}
                >
                  Registrar
                </EnlaceBoton>
              </TD>
            </TR>
          ))}
        </tbody>
      </Tabla>
    </Tarjeta>
  )
}

function TablaDeCambios({ cambios }: { cambios: Awaited<ReturnType<typeof cambiosRegistrados>> }) {
  return (
    <Tabla>
      <TablaCabecera>
        <TR>
          <TH>Fecha</TH>
          <TH className="text-right">Compra</TH>
          <TH className="text-right">Venta</TH>
          <TH>Fuente</TH>
        </TR>
      </TablaCabecera>
      <tbody>
        {cambios.map((c) => (
          <TR key={c.id}>
            <TD className="tabular">{fecha(c.fecha)}</TD>
            <TD className="tabular text-right">{cambioDelDolar(c.compra)}</TD>
            <TD className="tabular text-right">{cambioDelDolar(c.venta)}</TD>
            <TD className="text-texto-suave">{FUENTE[c.fuente] ?? c.fuente}</TD>
          </TR>
        ))}
      </tbody>
    </Tabla>
  )
}
