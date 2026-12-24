import { FileDown } from 'lucide-react'
import { redirect } from 'next/navigation'

import { EncabezadoPagina } from '@/components/estructura/encabezado-pagina'
import { IrALaTarjetaDelAviso } from '@/components/estructura/ir-a-la-tarjeta-del-aviso'
import { Insignia } from '@/components/ui/etiqueta-estado'
import { AccionesDeFila, SinDatos, TD, TH, TR, Tabla, TablaCabecera } from '@/components/ui/tabla'
import { Tarjeta } from '@/components/ui/tarjeta'
import { insumosDeOficina } from '@/lib/datos/atencion-materiales'
import { codigosParaElegir } from '@/lib/datos/codigos-para-elegir'
import { comprasDeMiArea } from '@/lib/datos/compras-del-area'
import { proveedoresParaCompra } from '@/lib/datos/proveedores'
import { loQueLeTocaAlArea, situacionDeLaCompraDelArea, type CompraDelArea } from '@/lib/dominio/compras-del-area'
import { comprobantePedido, compraConPdf } from '@/lib/dominio/proveedores'
import { fecha, moneda } from '@/lib/format'
import { exigirPermiso, puede } from '@/lib/sesion'

import { NuevaCompraDirecta } from '../ordenes/formulario-directa'

import { AccionesDelArea } from './acciones-del-area'

export const metadata = { title: 'Mis órdenes de compra' }

/**
 * La OC directa de un área administrativa (Administración, Recursos Humanos,
 * Contabilidad; permiso `compras.directa_area`, migración 20261204420000): lo
 * de su oficina, sin RQ. Gerencia la aprueba, Tesorería la paga y el área la
 * marca «Recibido» cuando llega; no va al conductor ni al almacén. Cada área
 * ve solo las suyas.
 */
export default async function PaginaComprasDeMiArea() {
  const perfil = await exigirPermiso('compras.directa_area')
  // El administrador entra a todo sin el permiso, pero no es de ningún área y la
  // base no le da esta lista: las de todas las áreas las lee en «Órdenes de compra».
  if (!perfil.permisos.includes('compras.directa_area')) redirect('/compras/ordenes?de=oficina')
  const [compras, proveedores, materiales, codigos] = await Promise.all([
    comprasDeMiArea(),
    // Lo de oficina, sin lo de planta (observaciones de Administración, pedidos 24 y
    // 30): los proveedores y los insumos de la base de Administración.
    proveedoresParaCompra('oficina'),
    insumosDeOficina(),
    codigosParaElegir(),
  ])
  const area = compras[0]?.area
  const esperan = compras.filter((c) => c.aprobacion === 'POR_APROBAR').length
  const lesToca = compras.filter((c) => loQueLeTocaAlArea(c) !== null).length

  return (
    <>
      <EncabezadoPagina
        titulo="Mis órdenes de compra"
        descripcion={area ? `Las de ${area}` : undefined}
        ayuda="Lo que tu área compra directo, sin requerimiento: para su oficina o para una unidad, con su código interno. El número OC-…-MW lo pone el sistema; Gerencia la aprueba, Tesorería la paga y, cuando llega, tú la marcas «Recibido». No pasa por el almacén ni por el conductor: suma al costo de su código desde que Gerencia la aprueba."
        migas={[{ titulo: 'Compras' }, { titulo: 'Mis órdenes de compra' }]}
        acciones={
          <NuevaCompraDirecta
            deArea
            proveedores={proveedores}
            materiales={materiales}
            codigos={codigos}
            puedeRegistrarProveedor={puede(perfil, ['proveedores.editar', 'proveedores.oficina'])}
            padronProveedor="oficina"
          />
        }
      />
      <IrALaTarjetaDelAviso siNoEsta="La orden del aviso no está entre las de tu área." />

      {(esperan > 0 || lesToca > 0) && (
        <p className="mb-5 text-sm text-texto-suave">
          {[
            esperan > 0 ? `${esperan} ${esperan === 1 ? 'espera' : 'esperan'} la aprobación de Gerencia` : null,
            lesToca > 0 ? `${lesToca} ${lesToca === 1 ? 'espera' : 'esperan'} que adjuntes el comprobante o la marques «Recibido»` : null,
          ]
            .filter(Boolean)
            .join(' · ')}
          .
        </p>
      )}

      {/* La base da hasta 300 (`compras_de_mi_area`): que no parezca que las viejas se perdieron. */}
      {compras.length >= 300 && <p className="mb-5 text-xs text-texto-suave">Se ven las 300 más nuevas.</p>}
      <Tarjeta className="overflow-hidden">
        <Tabla apilada>
          <TablaCabecera>
            <tr>
              <TH className="md:w-1/3">Orden</TH>
              <TH className="hidden text-right md:table-cell">Monto</TH>
              <TH className="hidden md:table-cell">En qué va</TH>
              <TH className="relative text-right md:w-72">
                <span className="sr-only">Acciones</span>
              </TH>
            </tr>
          </TablaCabecera>
          <tbody>
            {compras.length === 0 ? (
              <SinDatos
                titulo="Tu área todavía no tiene órdenes de compra"
                descripcion="Emite una con «Nueva OC de tu área»: Gerencia la aprueba y Tesorería la paga."
              />
            ) : (
              compras.map((c) => <FilaCompraDelArea key={c.id} compra={c} />)
            )}
          </tbody>
        </Tabla>
      </Tarjeta>
    </>
  )
}

function FilaCompraDelArea({ compra: c }: { compra: CompraDelArea }) {
  const numero = c.numero ?? 'OC sin número'
  const situacion = situacionDeLaCompraDelArea(c)
  const toca = loQueLeTocaAlArea(c)
  const divisa = c.moneda === 'USD' ? 'USD' : 'PEN'
  const aprobada = c.aprobacion === 'APROBADA'
  const enCurso = (
    <>
      <Insignia tono={situacion.tono}>{situacion.etiqueta}</Insignia>
      {c.aprobacion === 'RECHAZADA' && c.motivo_rechazo && <p className="mt-1 text-xs text-texto-suave">Motivo: {c.motivo_rechazo}</p>}
      {c.aprobacion === 'ANULADA' && c.motivo_anulacion && <p className="mt-1 text-xs text-texto-suave">Motivo: {c.motivo_anulacion}</p>}
      {c.recibida_en && (
        <p className="mt-1 text-xs text-texto-suave">
          Recibida el {fecha(c.recibida_en)}
          {c.receptor ? ` por ${c.receptor}` : ''}
        </p>
      )}
      {toca && <p className="mt-1 text-xs font-medium text-aviso">{toca}</p>}
    </>
  )
  return (
    <TR id={`oc-${c.id}`} data-fila-de={c.id} data-compra={c.numero ?? c.referencia} className="scroll-mt-20 target:bg-acento-suave">
      <TD>
        <span className="tabular font-semibold whitespace-nowrap text-texto">{numero}</span>
        <p className="text-xs text-texto">{c.proveedor}</p>
        {c.motivo && <p className="text-xs text-pretty text-texto-suave">{c.motivo}</p>}
        <p className="text-xs text-texto-suave">
          {[c.codigo_interno, comprobantePedido(c.con_factura).etiqueta, fecha(c.creado_en), c.emisor ? `emitió ${c.emisor}` : null]
            .filter(Boolean)
            .join(' · ')}
        </p>
        {/* En el teléfono el monto y en qué va viajan bajo el número. */}
        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 md:hidden">
          <span className="tabular text-sm font-semibold whitespace-nowrap text-texto">{moneda(c.total, divisa)}</span>
          <span className="text-xs text-texto-suave">total</span>
        </div>
        <div className="mt-1 md:hidden">{enCurso}</div>
      </TD>
      <TD className="hidden text-right md:table-cell">
        <span className="tabular whitespace-nowrap text-texto">{moneda(c.total, divisa)}</span>
      </TD>
      <TD className="hidden md:table-cell">{enCurso}</TD>
      <TD>
        <AccionesDeFila>
          {compraConPdf(c.aprobacion) && (
            <a
              href={`/compras/${c.id}/pdf`}
              target="_blank"
              rel="noopener"
              className="inline-flex min-h-11 items-center gap-1 px-1 text-xs text-acento hover:underline sm:min-h-0 sm:px-0"
              aria-label={`Descargar el PDF de la ${numero}`}
            >
              <FileDown aria-hidden className="size-4" />
              PDF
            </a>
          )}
          {aprobada && (
            <AccionesDelArea id={c.id} numero={numero} conFactura={c.con_factura} recibida={c.recibida_en !== null} total={c.total} moneda={c.moneda} />
          )}
        </AccionesDeFila>
      </TD>
    </TR>
  )
}
