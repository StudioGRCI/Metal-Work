'use client'

import { Plus, ShoppingCart, Trash2 } from 'lucide-react'
import { Fragment, type ReactNode, useMemo, useRef, useState } from 'react'

import { registrarDocumentoCompra } from '@/app/(app)/materiales/atencion/acciones-documentos'
import { CodigoInternoConLista } from '@/components/codigo-interno/elegir-codigo'
import { AbiertosDelMaterial } from '@/components/compras/abiertos-del-material'
import { MotivoParaSeguir } from '@/components/compras/motivo-para-seguir'
import { PrecioConOSinIgv } from '@/components/compras/precio-con-o-sin-igv'
import { Boton } from '@/components/ui/boton'
import { AreaTexto, Campo, Entrada, Seleccion } from '@/components/ui/campos'
import { ElegirArchivo } from '@/components/ui/elegir-archivo'
import { Insignia } from '@/components/ui/etiqueta-estado'
import { EnvioAnterior } from '@/components/ui/envio-anterior'
import { PieDeVentana } from '@/components/ui/pie-de-ventana'
import { SeleccionBuscable } from '@/components/ui/seleccion-buscable'
import { Ventana } from '@/components/ui/ventana'
import { yaEntroEnLaVentana, yaEntroLaPrimeraVez } from '@/lib/acciones'
import type { MaterialParaConteo } from '@/lib/datos/atencion-materiales'
import type { ProveedorParaCompra } from '@/lib/datos/proveedores'
import { AYUDA_CODIGO_INTERNO } from '@/lib/dominio/codigo-interno'
import { CODIGOS_FIJOS, type CodigoParaElegir } from '@/lib/dominio/codigos-internos'
import { enLaMismaUnidad, loQueNoSeCompra, repartoDeLaCompra, type Resto } from '@/lib/dominio/compra-a-medias'
import {
  cantidadDeLaLinea,
  escribirEn,
  type Escrito,
  importeDeLinea,
  loEscrito,
  montosCompra,
  notaDeLaLinea,
  precioSinIgv,
  precioValido,
  seVacio,
  type UnidadDeCompra,
  unidadDeCompra,
  unidadesDelRechazo,
} from '@/lib/dominio/compra-materiales'
import { deDondeSaleElProveedor, type ProveedorDelMaterial } from '@/lib/dominio/proveedor-de-material'
import { comprobantePedido } from '@/lib/dominio/proveedores'
import { esRechazoDelMotivo } from '@/lib/dominio/seguir-sin-esperar'
import { laCompilacionDeLaPestana, pasoTrasLoQueQuedo, useCursorAlRechazo, useEnvio, useIdDelEnvio } from '@/lib/envio'
import { cantidad as formatoCantidad, moneda as formatoMoneda, precioUnitario } from '@/lib/format'
import { NO_QUEDO_SIN_RESPUESTA, NO_SE_CONFIRMO, esOtroArchivoEnLaRuta, subirArchivoPrivado } from '@/lib/subida-privada'

import { SelectorProveedor } from '../selector-proveedor'
import { emitirCompraDeInsumos, emitirCompraDelArea, emitirCompraDirecta } from './acciones'
import type { MaterialDadoDeAlta } from './acciones-material'
import { LoQueNoSeCompra } from './lo-que-no-se-compra'
import { type CatalogosDeAlta, fraseDeLaOrden, VentanaMaterialNuevo } from './nuevo-material'
import { AvisoFacturaDeLaOrden, CamposDeLaFactura, faltaEnLaFactura, useDatosDeFactura, useDetectorDeFactura } from './detector-oc'

/**
 * Una línea de la orden: un material, su precio como lo da el proveedor (con
 * IGV o sin IGV) y los insumos de RQ que compra (vacío en la directa).
 * La cantidad y el precio llevan la unidad en que se escribieron; sin nada
 * escrito, la cantidad es lo que falta de sus insumos; `resto`, lo que pasa con lo
 * que la cantidad no alcanza a comprar.
 */
type Linea = { clave: string; material_id: string; cantidad: Escrito | null; precio: Escrito | null; conIgv: boolean; insumos: InsumoParaCompra[]; resto: Resto }

/** Lo que se dice al emitir; `aRevisar` si la orden salió pero su comprobante no quedó, o no se sabe. */
export type Emitida = { texto: string; aRevisar: boolean }

/** Un insumo de un RQ que espera su compra: lo que falta de él, y de qué RQ y código interno es. */
export type InsumoParaCompra = {
  /** El insumo (`requerimiento_lineas.id`). */
  id: string
  requerimiento_id: string
  requerimiento: string
  area: string
  codigo_interno: string
  descripcion: string
  /** Lo que falta: lo pedido menos lo que Almacén tenía. */
  falta: number
  unidad: string
  /** El material del catálogo de Almacén con que se pidió: la línea de la orden lo trae puesto. */
  material_id: string | null
  /**
   * Su RQ espera todavía la revisión de stock de Almacén, y ya esperó sus días
   * hábiles (regla 17, entrega 4): se compra con un motivo corto, la orden llega
   * a Gerencia marcada «sin revisión de stock» y Almacén recibe el aviso.
   */
  sinRevision?: boolean
  /**
   * Va sin la revisión de stock de Almacén: el de arriba, o el que ya se compró
   * sin ella y vuelve a comprarse (una OC rechazada, lo que faltó de una parcial).
   */
  sinRevisionDeStock?: boolean
}

function lineaVacia(conIgv = false): Linea {
  return { clave: crypto.randomUUID(), material_id: '', cantidad: null, precio: null, conIgv, insumos: [], resto: 'DESPUES' }
}

const redondeo = (n: number) => Math.round(n * 1000) / 1000

/** Lo que la línea no alcanza a comprar, si va en la unidad en que se pidió. */
const noSeCompra = (l: { va: UnidadDeCompra; cantidad: string; insumos: InsumoParaCompra[] }) =>
  enLaMismaUnidad(l.va.unidad, l.insumos) ? loQueNoSeCompra(l.cantidad, l.insumos) : 0

/** Lo que falta de los insumos de la línea, sumado: la cantidad que viene puesta. */
const loPedido = (insumos: InsumoParaCompra[]) => (insumos.length > 0 ? String(redondeo(insumos.reduce((suma, x) => suma + x.falta, 0))) : '')

/**
 * Las líneas de la orden que junta insumos: una por material, con lo que falta
 * de él en cada RQ sumado. El insumo sin material del catálogo va en su propia
 * línea, para que se elija qué se compra.
 */
function lineasDeInsumos(insumos: InsumoParaCompra[], delCatalogo: Set<string>): Linea[] {
  const porMaterial = new Map<string, Linea>()
  for (const i of insumos) {
    const material = i.material_id && delCatalogo.has(i.material_id) ? i.material_id : ''
    const clave = material || `sin-material-${i.id}`
    const linea = porMaterial.get(clave) ?? { ...lineaVacia(), material_id: material }
    linea.insumos = [...linea.insumos, i]
    porMaterial.set(clave, linea)
  }
  return [...porMaterial.values()]
}

const ACEPTA_PDF = 'application/pdf,.pdf'

/**
 * «No se pudo cargar el archivo. No tienes permiso…» → «no se pudo cargar el
 * archivo. No tienes permiso…», para ir detrás de «no se adjuntó:» sin perder el
 * motivo, que es lo que dice qué hacer.
 */
function dentroDeOtraOracion(texto: string) {
  const t = /[.!?]$/.test(texto.trim()) ? texto.trim() : `${texto.trim()}.`
  return /^[A-ZÁÉÍÓÚÑ][a-záéíóúñ]/.test(t) ? t[0].toLowerCase() + t.slice(1) : t
}

/**
 * Por qué no se adjuntó el comprobante, con una sola indicación de qué hacer:
 * sin permiso, desde la lista tampoco entra, así que se avisa al administrador;
 * lo que pide volver a intentar se vuelve a intentar desde la lista.
 */
function noSeAdjunto(nombre: string, o: 'a' | 'o', error: string) {
  if (error === NO_QUEDO_SIN_RESPUESTA) return `${nombre} no se adjuntó: no llegó la respuesta. Adjúntal${o} desde la lista.`
  const motivo = dentroDeOtraOracion(error)
  if (/\bpermisos?\b/i.test(motivo)) return `${nombre} no se adjuntó: ${motivo} Avisa al administrador.`
  const insiste = / Inténtalo de nuevo; si vuelve a pasar, avisa al administrador\.$/
  const sinReintento = motivo.replace(insiste, '').replace(/ y vuelve a intentar\.$/, '.')
  const siVuelve = insiste.test(motivo) ? '; si vuelve a pasar, avisa al administrador' : ''
  return `${nombre} no se adjuntó: ${sinReintento} Adjúntal${o} desde la lista${siVuelve}.`
}

async function esPdf(archivo: File) {
  return archivo.size > 0 && archivo.size <= 20 * 1024 * 1024 && (await archivo.slice(0, 5).text()) === '%PDF-'
}

/**
 * La orden de compra directa: proveedor del padrón, materiales del catálogo de
 * Almacén, cantidad y precio (con IGV o sin IGV), y por qué se compra. Dice si viene con
 * factura o sin ella —sin factura igual se pide un comprobante— y para qué
 * unidad es (código interno, o PLANTA). El comprobante se puede adjuntar aquí
 * mismo o después, desde la lista.
 */
export function NuevaCompraDirecta({
  proveedores,
  materiales,
  codigos,
  puedeRegistrarProveedor,
  altaDeMaterial = null,
  deArea = false,
  padronProveedor,
}: {
  proveedores: ProveedorParaCompra[]
  materiales: MaterialParaConteo[]
  /** `oficina`: elige de la base de Administración y registra en ella (decisión D6). */
  padronProveedor?: 'oficina'
  /** Para el buscador de código interno; `null` si la lista no se pudo leer. */
  codigos: CodigoParaElegir[] | null
  puedeRegistrarProveedor: boolean
  /** Categorías y unidades para dar de alta el material que falta; `null` si quien compra no puede darlo de alta. */
  altaDeMaterial?: CatalogosDeAlta | null
  /**
   * La OC directa de un área administrativa (Administración, RR. HH.,
   * Contabilidad; migración 20261204420000): lo de su oficina. Gerencia la
   * aprueba, Tesorería la paga y el área la recibe; no va al conductor.
   */
  deArea?: boolean
}) {
  const [abierta, setAbierta] = useState(false)
  // Cada apertura monta el formulario de cero; los ids, no (`useIdsDeLaCompra`).
  const [vez, setVez] = useState(0)
  const ids = useIdsDeLaCompra(deArea ? 'directa-del-area' : 'directa')
  const [aviso, setAviso] = useState<Emitida | null>(null)
  return (
    <>
      <Boton
        type="button"
        onClick={() => {
          setAviso(null)
          ids.abrir()
          setVez((v) => v + 1)
          setAbierta(true)
        }}
      >
        <Plus aria-hidden className="size-4" />
        {deArea ? 'Nueva OC de tu área' : 'Nueva OC directa'}
      </Boton>
      {aviso && (
        <p role="status" className={`basis-full text-sm ${aviso.aRevisar ? 'text-aviso' : 'text-exito'}`}>
          {aviso.texto}
        </p>
      )}
      <Ventana
        abierta={abierta}
        alCerrar={() => setAbierta(false)}
        titulo={deArea ? 'Nueva orden de compra de tu área' : 'Nueva orden de compra directa'}
        descripcion={
          deArea
            ? 'Lo de tu oficina, o de una unidad: suma al costo del código que pongas. El número OC-…-MW lo pone el sistema; Gerencia la aprueba, Tesorería la paga y, cuando llegue, la marcas «Recibido».'
            : 'Sin requerimiento: para el almacén. El número OC-…-MW lo pone el sistema y Gerencia la aprueba antes de que el conductor la recoja.'
        }
        ancho="xl"
      >
        <EnvioAnterior texto={ids.anterior} />
        {ids.listos && (
          <FormularioCompraDirecta
            key={vez}
            ids={ids}
            alCancelar={() => setAbierta(false)}
            proveedores={proveedores}
            materiales={materiales}
            codigos={codigos}
            puedeRegistrarProveedor={puedeRegistrarProveedor}
            altaDeMaterial={altaDeMaterial}
            deArea={deArea}
            padronProveedor={padronProveedor}
            alTerminar={(emitida) => {
              setAbierta(false)
              ids.otros()
              setAviso(emitida)
            }}
          />
        )}
      </Ventana>
    </>
  )
}

/**
 * «Generar OC» con los insumos marcados en «Por comprar»: de uno o de varios RQ
 * del mismo tipo, para un proveedor. El mismo formulario de la directa, con una
 * línea por material y lo que falta de él ya puesto: queda el precio. Cada
 * insumo sigue con su RQ y su código interno; el motivo lo pone la base.
 */
export function GenerarCompraDeInsumos({
  grupo,
  insumos,
  proveedores,
  materiales,
  puedeRegistrarProveedor,
  altaDeMaterial = null,
  padronProveedor,
  alEmitir,
}: {
  /** `oficina`: la OC de un RQA elige de la base de Administración (decisión D6). */
  padronProveedor?: 'oficina'
  /** El grupo de «Por comprar»: el envío pendiente de uno no lo toma la ventana de otro. */
  grupo: string
  insumos: InsumoParaCompra[]
  proveedores: ProveedorParaCompra[]
  materiales: MaterialParaConteo[]
  puedeRegistrarProveedor: boolean
  /** Categorías y unidades para dar de alta el material que falta; `null` si quien compra no puede darlo de alta. */
  altaDeMaterial?: CatalogosDeAlta | null
  /** Al emitirla: la lista desmarca lo que ya va en la orden. */
  alEmitir: (emitida: Emitida) => void
}) {
  const [abierta, setAbierta] = useState(false)
  const [vez, setVez] = useState(0)
  const ids = useIdsDeLaCompra(`insumos:${grupo}`)
  const rqs = new Set(insumos.map((i) => i.requerimiento_id)).size
  return (
    <>
      <Boton
        type="button"
        disabled={insumos.length === 0}
        onClick={() => {
          ids.abrir()
          setVez((v) => v + 1)
          setAbierta(true)
        }}
      >
        <ShoppingCart aria-hidden className="size-4" />
        Generar OC
        {insumos.length > 0 && (
          <span className="tabular text-xs font-normal">
            · {insumos.length} {insumos.length === 1 ? 'insumo' : 'insumos'}
            {rqs > 1 ? ` de ${rqs} RQ` : ''}
          </span>
        )}
      </Boton>
      <Ventana
        abierta={abierta}
        alCerrar={() => setAbierta(false)}
        titulo={rqs > 1 ? `Generar OC de ${rqs} requerimientos` : `Generar OC del ${insumos[0]?.requerimiento ?? 'requerimiento'}`}
        descripcion="Una línea por material, con lo que falta de él en cada requerimiento. Gerencia la aprueba y el conductor la deja en almacén; Almacén la recepciona y cada requerimiento queda listo."
        ancho="xl"
      >
        <EnvioAnterior texto={ids.anterior} />
        {ids.listos && (
          <FormularioCompraDirecta
            key={vez}
            ids={ids}
            alCancelar={() => setAbierta(false)}
            insumos={insumos}
            proveedores={proveedores}
            materiales={materiales}
            puedeRegistrarProveedor={puedeRegistrarProveedor}
            altaDeMaterial={altaDeMaterial}
            padronProveedor={padronProveedor}
            alTerminar={(emitida) => {
              setAbierta(false)
              ids.otros()
              alEmitir(emitida)
            }}
          />
        )}
      </Ventana>
    </>
  )
}

/**
 * Los ids de la orden y de su comprobante viven en el botón que abre la
 * ventana, no en el formulario que se rehace al abrirla: tras «No llegó la
 * respuesta», cancelar y volver a abrir lleva los mismos, y la base no emite
 * otra OC numerada con lo mismo (decimoquinta pasada). Se renuevan con el ok,
 * cuando la base dice que ya quedó o cuando, al volver a abrir, la base dice
 * que aquella orden entró (`anterior`).
 */
function useIdsDeLaCompra(donde: string) {
  const factura = useIdDelEnvio(undefined, undefined, `factura-de-la-orden:${donde}`)
  const orden = useIdDelEnvio('orden_compra', (cuentas) => factura.otro(cuentas), donde)
  return {
    listos: Boolean(orden.id && factura.id),
    orden: orden.id ?? '',
    factura: factura.id ?? '',
    anterior: orden.anterior,
    abrir() {
      orden.abrir()
      factura.abrir()
    },
    salio() {
      orden.salio()
      factura.salio()
    },
    otros() {
      orden.otro()
      factura.otro()
    },
  }
}

function FormularioCompraDirecta({
  ids,
  alCancelar,
  insumos,
  proveedores,
  materiales,
  codigos = null,
  puedeRegistrarProveedor,
  altaDeMaterial = null,
  deArea = false,
  padronProveedor,
  alTerminar,
}: {
  ids: ReturnType<typeof useIdsDeLaCompra>
  padronProveedor?: 'oficina'
  alCancelar: () => void
  /** Los insumos de RQ que compra la orden; sin ellos, es la directa. */
  insumos?: InsumoParaCompra[]
  proveedores: ProveedorParaCompra[]
  materiales: MaterialParaConteo[]
  /** La lista del código interno de la directa; la de insumos lleva el de cada RQ. */
  codigos?: CodigoParaElegir[] | null
  puedeRegistrarProveedor: boolean
  altaDeMaterial?: CatalogosDeAlta | null
  /** La OC de un área administrativa: ver `NuevaCompraDirecta`. */
  deArea?: boolean
  alTerminar: (emitida: Emitida) => void
}) {
  // Un reintento manda los mismos y la base devuelve la misma orden y el mismo
  // documento, sin duplicar.
  const { orden: id, factura: idFactura } = ids
  // La orden salió pero su comprobante no quedó, o no se sabe: el aviso no va en verde.
  const aRevisar = useRef(false)
  const [proveedorId, setProveedorId] = useState('')
  const [condicion, setCondicion] = useState('CONTADO')
  const [dias, setDias] = useState(0)
  const [divisa, setDivisa] = useState<'PEN' | 'USD'>('PEN')
  const [conFactura, setConFactura] = useState(true)
  // La orden de insumos trae puestos los materiales que faltan, con lo que
  // falta de cada uno: solo queda el precio.
  const [llenadas, setLineas] = useState<Linea[]>(() =>
    insumos && insumos.length > 0 ? lineasDeInsumos(insumos, new Set(materiales.map((m) => m.id))) : [lineaVacia()],
  )
  const deInsumos = Boolean(insumos)
  const requerimientos = useMemo(() => {
    const vistos = new Map<string, InsumoParaCompra>()
    for (const i of insumos ?? []) if (!vistos.has(i.requerimiento_id)) vistos.set(i.requerimiento_id, i)
    return [...vistos.values()]
  }, [insumos])
  const sinRevision = requerimientos.filter((r) => r.sinRevision)

  // Los materiales que se dieron de alta con la ventana abierta: la lista de la
  // pantalla no los trae hasta que se ponga al día, y la línea tiene que poder elegirlos.
  const [nuevos, setNuevos] = useState<MaterialParaConteo[]>([])
  // La línea que pidió el alta (queda con el material elegido) y la apertura de la ventana.
  const [altaPara, setAltaPara] = useState<string | null>(null)
  // Lo que se buscó en la lista sin encontrarlo: ya viene escrito en «Nombre».
  const [sugeridoAlta, setSugeridoAlta] = useState('')
  const [vezAlta, setVezAlta] = useState(0)
  const [avisoAlta, setAvisoAlta] = useState<string | null>(null)
  const catalogo = useMemo(() => {
    const vistos = new Set(materiales.map((m) => m.id))
    return [...materiales, ...nuevos.filter((n) => !vistos.has(n.id))]
  }, [materiales, nuevos])
  // Los que cambiaron de unidad con la ventana abierta, por lo que dijo el rechazo:
  // valen hasta que la lista se ponga al día.
  const [cambiadas, setCambiadas] = useState<{ en: MaterialParaConteo[]; unidades: Map<string, string> }>({ en: materiales, unidades: new Map() })
  const deAhora = cambiadas.en === materiales ? cambiadas.unidades : null
  const porId = useMemo(() => {
    const conLaDeAhora = (m: MaterialParaConteo) => {
      const unidad = deAhora?.get(m.codigo)
      return unidad ? { ...m, unidad, unidad_pendiente: false } : m
    }
    return new Map(catalogo.map((m) => [m.id, conLaDeAhora(m)]))
  }, [catalogo, deAhora])
  const opcionesMaterial = useMemo(
    () =>
      [...porId.values()].map((m) => ({
        valor: m.id,
        etiqueta: m.descripcion,
        // Con su proveedor, para reconocerlo y para buscar por él lo que vende.
        detalle: [m.codigo, m.unidad_pendiente ? `${m.unidad ?? 'unidad'} por confirmar` : m.unidad, m.proveedor?.nombre].filter(Boolean).join(' · '),
      })),
    [porId],
  )
  // En qué unidad va cada línea: la de unidad por confirmar (regla 20) se compra
  // en la que se pidió, y Almacén la confirma al recibirla.
  const vaEn = (l: Linea, material: Pick<MaterialParaConteo, 'unidad' | 'unidad_pendiente'> | undefined) =>
    unidadDeCompra(material, l.insumos.map((x) => x.unidad))
  // La cantidad y el precio salen de lo escrito y de la unidad de ahora: si el
  // material pasó a contarse en otra, quedan por escribir y la nota lo dice.
  const lineas = llenadas.map((l) => {
    const va = vaEn(l, porId.get(l.material_id))
    return { ...l, va, cantidad: cantidadDeLaLinea(l.cantidad, va, loPedido(l.insumos)), precio: loEscrito(l.precio, va) ?? '', precioSeVacio: seVacio(l.precio, va) !== null, nota: notaDeLaLinea(va, l.cantidad, l.precio) }
  })
  const proveedorDe = useMemo(() => new Map(catalogo.map((m) => [m.id, m.proveedor ?? null])), [catalogo])
  const sinSuProveedor = useMemo(() => new Set(catalogo.filter((m) => m.proveedorSinLeer).map((m) => m.id)), [catalogo])
  function pedirAlta(clave: string, texto: string) {
    setAvisoAlta(null)
    setSugeridoAlta(texto)
    setAltaPara(clave)
    setVezAlta((v) => v + 1)
  }
  function materialDadoDeAlta(m: MaterialDadoDeAlta) {
    setNuevos((n) => [...n.filter((x) => x.id !== m.id), { id: m.id, descripcion: m.descripcion, codigo: m.codigo, unidad: m.unidad }])
    // Queda elegido en la línea que lo pidió, salvo que otra ya lo lleve.
    const clave = altaPara
    const quedoElegido = Boolean(clave) && !lineas.some((x) => x.material_id === m.id)
    if (clave && quedoElegido) setLineas((ls) => ls.map((l) => (l.clave === clave ? conMaterial(l, porId.get(m.id) ?? m) : l)))
    setAltaPara(null)
    setAvisoAlta(fraseDeLaOrden(m, quedoElegido))
  }
  // La misma cuenta de la base (`montos_de_compras`): la línea escrita con IGV
  // parte de lo que cobra el proveedor, y el total es el de su factura.
  const montos = montosCompra(
    lineas.map((l) => ({ cantidad: l.cantidad, precio: l.precio === '' ? null : l.precio, conIgv: l.conIgv })),
    conFactura,
  )
  const detector = useDetectorDeFactura(ACEPTA_PDF, 20)
  const datosFactura = useDatosDeFactura()
  // Con la factura elegida, su número y su fecha son obligatorios.
  const [hayFactura, setHayFactura] = useState(false)

  function elegirProveedor(p: ProveedorParaCompra | undefined) {
    setProveedorId(p?.id ?? '')
    if (p) {
      setCondicion(p.condicion_pago)
      setDias(p.dias_credito)
    }
  }
  // Lo escrito antes de elegir el material vale en la unidad del que se elige.
  function conMaterial(l: Linea, material: Pick<MaterialParaConteo, 'id' | 'unidad' | 'unidad_pendiente'> | undefined): Linea {
    const deEste = (e: Escrito | null) => (e?.unidad === null ? escribirEn(vaEn(l, material), e.valor) : e)
    return { ...l, material_id: material?.id ?? '', cantidad: deEste(l.cantidad), precio: deEste(l.precio) }
  }
  // Una cotización viene toda con IGV o toda sin IGV: lo que se elige en una
  // línea vale también para las que todavía no tienen precio.
  function cambiarIgv(clave: string, conIgv: boolean) {
    const conPrecio = new Set(lineas.filter((l) => l.precio !== '').map((l) => l.clave))
    setLineas((ls) => ls.map((l) => (l.clave === clave || !conPrecio.has(l.clave) ? { ...l, conIgv } : l)))
  }

  const { alEnviar, enviando, error, limpiar } = useEnvio(
    async (_previo, datos) => {
      const factura = datos.get('factura')
      datos.delete('factura')
      datos.delete('factura_numero')
      datos.delete('factura_fecha')
      const nombre = conFactura ? 'La factura' : 'El comprobante'
      const o = conFactura ? 'a' : 'o'
      aRevisar.current = false
      // Un archivo elegido cuenta aunque pese 0 bytes: tomarlo por «sin
      // archivo» emitía la orden sin decir que el PDF se quedó fuera.
      const adjuntando = factura instanceof File && factura.name !== ''
      if (adjuntando && factura.size === 0) {
        return { ok: false, error: `${nombre} está vací${o}: elige otr${o} o quítal${o} para adjuntarl${o} después.` }
      }
      if (adjuntando && !(await esPdf(factura))) {
        return { ok: false, error: `${nombre} debe ser un PDF de hasta 20 MB. Quítal${o} para adjuntarl${o} después.` }
      }
      // Antes de emitir: la orden no sale con una factura sin su número o su fecha.
      const falta = adjuntando && conFactura ? faltaEnLaFactura(datosFactura.numero, datosFactura.fecha) : null
      if (falta) return { ok: false, error: `${falta} O quita el PDF para adjuntarlo después.` }
      datos.set('compilacion', laCompilacionDeLaPestana() ?? '')
      datos.set(
        'lineas',
        JSON.stringify(
          lineas.map((l) => ({
            material_id: l.material_id,
            cantidad: l.cantidad,
            // Como texto: con diez decimales, un número ya no es exacto.
            precio: l.precio.trim(),
            con_igv: conFactura && l.conIgv,
            unidad: l.va.unidad,
            ...(deInsumos ? { insumos: l.insumos.map((i) => i.id), ...(noSeCompra(l) > 0 ? { resto: l.resto } : {}) } : {}),
          })),
        ),
      )
      ids.salio()
      const emitida = deInsumos
        ? await emitirCompraDeInsumos(null, datos)
        : deArea
          ? await emitirCompraDelArea(null, datos)
          : await emitirCompraDirecta(null, datos)
      const cambiaron = unidadesDelRechazo(emitida.ok ? null : emitida.error)
      if (cambiaron.size > 0) setCambiadas({ en: materiales, unidades: new Map([...(deAhora ?? []), ...cambiaron]) })
      // La orden ya había entrado y su archivo no: sin respuesta de la primera
      // vez, el comprobante nunca se envió. Se dice dónde adjuntarlo, como en la OS.
      if (!emitida.ok && adjuntando && yaEntroLaPrimeraVez(emitida.error)) {
        return {
          ok: false,
          error: `${yaEntroEnLaVentana(emitida.error)} ${nombre} que elegiste no se adjuntó: adjúntal${o} desde la fila de la orden, con «Adjuntar».`,
        }
      }
      if (!emitida.ok || !adjuntando) return emitida

      const documento = new FormData()
      documento.set('id', idFactura)
      documento.set('orden_compra_id', id)
      documento.set('tipo', conFactura ? 'FACTURA' : 'COMPROBANTE')
      documento.set('nombre_archivo', factura.name.trim().slice(0, 200))
      if (conFactura) {
        documento.set('factura_numero', datosFactura.numero)
        documento.set('factura_fecha', datosFactura.fecha)
      }
      const adjunta = await pasoTrasLoQueQuedo(() =>
        subirArchivoPrivado({
          bucket: 'documentos-compras',
          ruta: `compra/${id}/${idFactura}.pdf`,
          archivo: factura,
          contentType: 'application/pdf',
          registrar: () => registrarDocumentoCompra(null, documento),
        }),
      )
      // La orden ya quedó y la ventana se cierra: si el comprobante no subió, se
      // dice, en el color de lo que falta, y se adjunta desde la lista. Si no se
      // sabe, se mira antes: desde la lista va con otro id y, si había quedado,
      // saldría dos veces. Si entró otra cuenta a media subida, no sale a su
      // nombre: se dice que falta (`pasoTrasLoQueQuedo`).
      if (!adjunta.ok) {
        aRevisar.current = true
        if (adjunta.error.startsWith(NO_SE_CONFIRMO) || esOtroArchivoEnLaRuta(adjunta.error)) {
          return {
            ok: true,
            mensaje: `${emitida.mensaje} No se sabe si ${nombre.toLowerCase()} quedó adjunt${o}: recarga la lista y mira si está antes de adjuntarl${o} otra vez.`,
          }
        }
        return { ok: true, mensaje: `${emitida.mensaje} ${noSeAdjunto(nombre, o, adjunta.error)}` }
      }
      return { ok: true, mensaje: `${emitida.mensaje} ${conFactura ? 'Factura adjunta.' : 'Comprobante adjunto.'}` }
    },
    (r) => alTerminar({ texto: r.mensaje ?? 'Orden emitida.', aRevisar: aRevisar.current }),
    { alYaEntrar: ids.otros },
  )

  // Sin unidad no sale: el material pedido en dos, que la base rechaza siempre.
  const listas = lineas.every((l) => l.material_id && l.va.unidad && Number(l.cantidad) > 0 && precioValido(l.precio))
  // Al volver de un rechazo por el archivo, el cursor va a él; si no, al aviso (`PieDeVentana`).
  const campoFactura = useRef<HTMLInputElement>(null)
  const delMotivo = esRechazoDelMotivo(error)
  const laNombra = (l: Pick<Linea, 'material_id'>) => Boolean(error?.includes(`(${porId.get(l.material_id)?.codigo})`))
  // Las líneas que pasaron a otra unidad con la ventana abierta quedaron por
  // escribir: el rechazo va junto a ellas, no al pie, y se va al escribir.
  const porEscribir = unidadesDelRechazo(error).size > 0 ? lineas.filter((l) => laNombra(l) && l.nota?.falta) : []
  useCursorAlRechazo(enviando, error, () => {
    if (delMotivo) return document.getElementById('ocd-motivo-para-seguir')
    if (porEscribir.length > 0) return document.getElementById(`ocd-cant-${porEscribir[0].clave}`)
    return / está vací|debe ser un PDF/.test(error ?? '') ? campoFactura.current : null
  })
  function escribir(l: (typeof lineas)[number], campo: 'cantidad' | 'precio', valor: string) {
    if (porEscribir.includes(l)) limpiar()
    setLineas((ls) => ls.map((x) => (x.clave === l.clave ? { ...x, [campo]: escribirEn(l.va, valor) } : x)))
  }
  // El rechazo que nombra un material se va con él: al elegir otro o quitar la línea.
  function soltarRechazo(l: (typeof lineas)[number]) {
    if (laNombra(l)) limpiar()
  }
  // Y «se compra en KG» no se queda al lado del rechazo que dice que no: manda el rechazo.
  const notaDe = (l: (typeof lineas)[number]) => {
    if (!l.nota || (!l.nota.falta && laNombra(l))) return null
    if (porEscribir.includes(l)) return { texto: `La orden no salió. ${l.nota.texto}`, color: 'text-peligro' }
    return { texto: l.nota.texto, color: l.nota.falta ? 'text-aviso' : 'text-texto-suave' }
  }

  return (
    <>
    <form onSubmit={alEnviar} className="space-y-4">
        <input type="hidden" name="operacion_id" value={id} />
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectorProveedor
            id="ocd-proveedor"
            proveedores={proveedores}
            puedeRegistrar={puedeRegistrarProveedor}
            padron={padronProveedor}
            valor={proveedorId}
            alElegir={elegirProveedor}
          />
          <Campo etiqueta="Referencia del proveedor" htmlFor="ocd-referencia" ayuda="Su cotización o proforma. Si la dejas vacía, se usa el número de la orden.">
            <Entrada id="ocd-referencia" name="referencia" maxLength={100} placeholder="COT-0123" />
          </Campo>
          {deInsumos ? (
            <div className="rounded-xl border border-borde bg-superficie-2 p-3 text-sm sm:col-span-2">
              <p className="font-semibold text-texto">
                Atiende {requerimientos.length === 1 ? 'el requerimiento' : `${requerimientos.length} requerimientos`}
              </p>
              <ul className="mt-1 space-y-0.5 text-texto">
                {requerimientos.map((r) => (
                  <li key={r.requerimiento_id}>
                    <span className="tabular font-medium whitespace-nowrap">{r.requerimiento}</span> · {r.area} · código interno{' '}
                    <span className="tabular font-medium">{r.codigo_interno}</span>
                    {(r.sinRevision || r.sinRevisionDeStock) && (
                      <Insignia tono="aviso" className="ml-2 align-middle" data-sin-revision>
                        Sin revisión de stock
                      </Insignia>
                    )}
                  </li>
                ))}
              </ul>
              <p className="mt-1 text-xs text-texto-suave">
                Cada insumo lleva el código interno de su requerimiento: el costo de la orden se reparte entre ellos. El motivo de la orden sale de los requerimientos.
              </p>
            </div>
          ) : (
            <>
              <Campo etiqueta={deArea ? 'Para qué se compra' : 'Por qué se compra sin requerimiento'} htmlFor="ocd-motivo" requerido className="sm:col-span-2">
                <AreaTexto
                  id="ocd-motivo"
                  name="motivo"
                  required
                  minLength={5}
                  maxLength={500}
                  rows={2}
                  placeholder={deArea ? 'Por ejemplo: papel y tóner para la oficina de este mes.' : 'Por ejemplo: reposición de consumibles que bajaron del mínimo.'}
                />
              </Campo>
              <Campo
                etiqueta="Código interno"
                htmlFor="ocd-codigo"
                requerido
                ayuda={deArea ? 'OFICINA si es para tu oficina; si es para una unidad, el de la unidad (por ejemplo PLA_SR_O4_1_26/28). Al aprobarla Gerencia, suma al costo de ese código.' : AYUDA_CODIGO_INTERNO}
              >
                <CodigoInternoConLista id="ocd-codigo" name="codigo_interno" requerido valorInicial={deArea ? 'OFICINA' : 'PLANTA'} codigos={codigos} fijos={CODIGOS_FIJOS} />
              </Campo>
            </>
          )}
          <Campo etiqueta="Comprobante" htmlFor="ocd-comprobante" ayuda={comprobantePedido(conFactura).pide}>
            <Seleccion
              id="ocd-comprobante"
              name="con_factura"
              value={conFactura ? 'true' : 'false'}
              onChange={(e) => setConFactura(e.target.value === 'true')}
            >
              <option value="true">Con factura</option>
              <option value="false">Sin factura</option>
            </Seleccion>
          </Campo>
          <Campo etiqueta="Entrega estimada" htmlFor="ocd-fecha">
            <Entrada id="ocd-fecha" name="fecha_estimada" type="date" />
          </Campo>
          <Campo etiqueta="Moneda" htmlFor="ocd-moneda">
            <Seleccion id="ocd-moneda" name="moneda" value={divisa} onChange={(e) => setDivisa(e.target.value === 'USD' ? 'USD' : 'PEN')}>
              <option value="PEN">Soles</option>
              <option value="USD">Dólares</option>
            </Seleccion>
          </Campo>
          <Campo etiqueta="Pago" htmlFor="ocd-pago">
            <Seleccion
              id="ocd-pago"
              name="condicion"
              value={condicion}
              onChange={(e) => {
                setCondicion(e.target.value)
                if (e.target.value === 'CONTADO') setDias(0)
              }}
            >
              <option value="CONTADO">Contado</option>
              <option value="CREDITO">Crédito</option>
            </Seleccion>
          </Campo>
          <Campo etiqueta="Días de crédito" ayuda="0 para contado" htmlFor="ocd-dias">
            <Entrada
              id="ocd-dias"
              name="dias"
              type="number"
              min={condicion === 'CREDITO' ? 1 : 0}
              max={condicion === 'CREDITO' ? 365 : 0}
              value={dias}
              onChange={(e) => setDias(Number(e.target.value))}
            />
          </Campo>
        </div>

        <fieldset className="space-y-3">
          <legend className="mb-3 font-semibold text-texto">Materiales · {lineas.length}</legend>
          {/* Se anuncia una vez: cada línea dice lo suyo al llegar a su cantidad. Siempre montado, para que se lea. */}
          <p role="alert" className="sr-only" data-cambio-la-unidad>
            {porEscribir.length > 0 && `La orden no salió: ${porEscribir.length === 1 ? 'un material cambió' : `${porEscribir.length} materiales cambiaron`} de unidad.`}
          </p>
          {lineas.map((l, i) => (
            <div key={l.clave} className="grid gap-3 rounded-xl border border-borde p-3 sm:grid-cols-[minmax(0,1.6fr)_minmax(0,0.7fr)_minmax(0,2fr)_auto] sm:items-end">
              <Campo etiqueta={`Material ${i + 1}`} htmlFor={`ocd-mat-${l.clave}`}>
                <SeleccionBuscable
                  id={`ocd-mat-${l.clave}`}
                  aria-describedby={l.insumos.length > 0 && !l.material_id ? `ocd-falta-${l.clave}` : undefined}
                  requerido
                  valor={l.material_id}
                  onChange={(v) => {
                    soltarRechazo(l)
                    setLineas((ls) => ls.map((x) => (x.clave === l.clave ? conMaterial(x, porId.get(v)) : x)))
                  }}
                  marcador="Elige del catálogo…"
                  marcadorBusqueda="Nombre o código…"
                  opciones={opcionesMaterial.filter((o) => o.valor === l.material_id || !lineas.some((x) => x.material_id === o.valor))}
                  alNoEncontrar={altaDeMaterial ? { etiqueta: 'Darlo de alta', alElegir: (texto) => pedirAlta(l.clave, texto) } : undefined}
                />
              </Campo>
              {/* Sin material la orden no se puede emitir: se dice por qué. Si el que se
                  pidió está en la lista, lo quitó la persona, y basta con elegirlo. */}
              {l.insumos.length > 0 && !l.material_id && (
                <p id={`ocd-falta-${l.clave}`} className="text-xs text-aviso sm:order-2 sm:col-span-4" data-sin-su-material>
                  {!l.insumos.some((x) => x.material_id)
                    ? 'Se pidió sin un material del catálogo: elige con cuál se compra.'
                    : l.insumos.some((x) => x.material_id && porId.has(x.material_id))
                      ? 'Elige con qué material se compra.'
                      : 'El material que se pidió no se puede elegir: está de baja o le falta confirmar su unidad. Elige con cuál se compra.'}
                </p>
              )}
              <Campo etiqueta={`Cantidad${l.va.unidad ? ` (${l.va.unidad})` : ''}`} htmlFor={`ocd-cant-${l.clave}`}>
                <Entrada
                  id={`ocd-cant-${l.clave}`}
                  type="number"
                  inputMode="decimal"
                  min={0.001}
                  step="0.001"
                  required
                  value={l.cantidad}
                  aria-describedby={notaDe(l) ? `ocd-unidad-${l.clave}` : undefined}
                  aria-invalid={porEscribir.includes(l) || undefined}
                  // Al traerla el cursor desde abajo, que se lea su etiqueta con la unidad.
                  className="scroll-mt-16"
                  onChange={(e) => escribir(l, 'cantidad', e.target.value)}
                />
              </Campo>
              {/* En el teléfono, debajo de la cantidad; en el monitor, debajo de la fila. */}
              {notaDe(l) && (
                <p
                  id={`ocd-unidad-${l.clave}`}
                  className={`text-xs sm:order-1 sm:col-span-4 ${notaDe(l)?.color}`}
                  data-unidad-por-confirmar
                >
                  {notaDe(l)?.texto}
                </p>
              )}
              <PrecioConOSinIgv
                id={`ocd-precio-${l.clave}`}
                etiqueta={`Precio unitario${l.va.unidad ? ` por ${l.va.unidad}` : ''}`}
                de={`el material ${i + 1}`}
                descritoPor={l.precioSeVacio && notaDe(l) ? `ocd-unidad-${l.clave}` : undefined}
                porCorregir={l.precioSeVacio && porEscribir.includes(l)}
                valor={l.precio}
                conIgv={l.conIgv}
                conFactura={conFactura}
                moneda={divisa}
                requerido
                sinEquivalencia
                alCambiar={(v) => escribir(l, 'precio', v)}
                alCambiarIgv={(v) => cambiarIgv(l.clave, v)}
              />
              <Boton
                type="button"
                variante="fantasma"
                tamano="icono"
                aria-label={`Quitar el material ${i + 1}${l.insumos.length > 0 ? ' y sus insumos' : ''}`}
                disabled={lineas.length === 1}
                onClick={() => {
                  soltarRechazo(l)
                  setLineas((ls) => ls.filter((x) => x.clave !== l.clave))
                }}
              >
                <Trash2 aria-hidden className="size-4" />
              </Boton>
              <ImporteDeLaLinea linea={l} conFactura={conFactura} divisa={divisa} />
              <ProveedorDeLaLinea
                proveedor={proveedorDe.get(l.material_id) ?? null}
                sinLeer={sinSuProveedor.has(l.material_id)}
                elegido={proveedorId}
                // Solo si está en el padrón de quien compra.
                enElPadron={proveedores.find((p) => p.id === proveedorDe.get(l.material_id)?.proveedorId)}
                alElegir={elegirProveedor}
              />
              {altaDeMaterial && !l.material_id && (
                <div className="sm:order-2 sm:col-span-4">
                  <button
                    type="button"
                    onClick={() => pedirAlta(l.clave, '')}
                    className="inline-flex min-h-11 items-center gap-1 text-left text-xs font-medium text-acento underline-offset-2 hover:underline sm:min-h-0"
                  >
                    <Plus aria-hidden className="size-3.5" />
                    ¿No está en el catálogo? Darlo de alta
                  </button>
                </div>
              )}
              {l.insumos.length > 0 && (
                <LoQueNoSeCompra
                  className="sm:order-2 sm:col-span-4"
                  nombre={`ocd-resto-${l.clave}`}
                  compra={l.cantidad}
                  falta={noSeCompra(l) + Number(l.cantidad)}
                  queda={noSeCompra(l)}
                  unidad={l.va.unidad ?? ''}
                  deOficina={l.insumos.every((x) => x.requerimiento.startsWith('RQA-'))}
                  valor={l.resto}
                  alCambiar={(resto) => setLineas((ls) => ls.map((x) => (x.clave === l.clave ? { ...x, resto } : x)))}
                />
              )}
              {/* En qué orden se reparte, y cómo dárselo a otro. */}
              {l.insumos.length > 1 && noSeCompra(l) > 0 && l.resto === 'DESPUES' && (
                <p className="text-xs text-texto-suave sm:order-2 sm:col-span-4">
                  Va primero a los que más esperan. Para dárselo a otro, vuelve a la lista y desmarca los de antes.
                </p>
              )}
              {l.insumos.length > 0 && (
                <ul className="space-y-0.5 text-xs text-texto-suave sm:order-2 sm:col-span-4">
                  {repartoDeLaCompra(noSeCompra(l) > 0 && l.resto === 'DESPUES' ? l.cantidad : null, l.insumos).map(({ insumo: x, compra, queda }) => (
                    <li key={x.id}>
                      <span className="tabular font-medium text-texto">
                        {compra > 0 && queda > 0 && `${formatoCantidad(compra)} de `}
                        {formatoCantidad(x.falta)} {x.unidad}
                      </span>{' '}
                      {x.descripcion} · <span className="tabular">{x.requerimiento}</span> · {x.area} ·{' '}
                      <span className="tabular">{x.codigo_interno}</span>
                      {/* A quién no le alcanza: lo comprado va a los que más esperan. */}
                      {queda > 0 && (
                        <span className="font-medium text-aviso">
                          {' '}
                          · {compra > 0 ? `${queda === 1 ? 'queda' : 'quedan'} ${formatoCantidad(queda)} ${x.unidad} por comprar` : 'no va en esta orden: sigue por comprar'}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
          <div className="flex flex-wrap items-center justify-between gap-3">
            {deInsumos ? (
              <p className="text-xs text-texto-suave">Para comprar otro insumo, márcalo en la lista y vuelve a abrir la orden.</p>
            ) : (
              <Boton
                type="button"
                variante="contorno"
                tamano="sm"
                disabled={lineas.length >= 100}
                // La línea nueva sigue a la anterior: con IGV si así venía la cotización.
                onClick={() => setLineas((ls) => [...ls, lineaVacia(ls[ls.length - 1]?.conIgv)])}
              >
                <Plus aria-hidden className="size-4" />
                Agregar material
              </Boton>
            )}
            {/* Cada pieza no se parte; la línea sí, entre ellas. */}
            <p className="flex flex-wrap justify-end gap-x-4 gap-y-1 text-sm text-texto" data-montos-de-la-orden>
              {conFactura ? (
                <>
                  <span className="whitespace-nowrap">
                    Subtotal sin IGV <span className="tabular font-semibold">{formatoMoneda(montos.subtotal, divisa)}</span>
                  </span>
                  <span className="whitespace-nowrap text-texto-suave">
                    IGV <span className="tabular">{formatoMoneda(montos.igv, divisa)}</span>
                  </span>
                  <span className="whitespace-nowrap">
                    Total con IGV <span className="tabular font-semibold">{formatoMoneda(montos.total, divisa)}</span>
                  </span>
                </>
              ) : (
                <span className="whitespace-nowrap">
                  Total <span className="tabular font-semibold">{formatoMoneda(montos.total, divisa)}</span>
                </span>
              )}
            </p>
          </div>
          {/* Siempre montado: el aviso que nace ya con su texto no se anuncia. */}
          <p role="status" className={avisoAlta ? 'text-xs text-exito' : 'sr-only'}>
            {avisoAlta}
          </p>
          {catalogo.length === 0 && (
            <p className="text-sm text-texto-suave">
              {altaDeMaterial ? 'El catálogo está vacío: da de alta el primer material con «Darlo de alta».' : 'El catálogo de Almacén está vacío: Almacén da de alta los materiales.'}
            </p>
          )}
        </fieldset>
        {/* La directa que compra lo que ya pide un RQ o ya compra otra OC: lo dice, para unirla (entrega 4). */}
        {!deInsumos && !deArea && (
          <AbiertosDelMaterial
            para="compra"
            materiales={lineas.map((l) => l.material_id)}
            nombres={Object.fromEntries(catalogo.map((m) => [m.id, m.descripcion]))}
          />
        )}

        <Campo
          etiqueta={conFactura ? 'Factura (opcional)' : 'Comprobante (opcional)'}
          htmlFor="ocd-factura"
          ayuda={
            conFactura
              ? 'Si todavía no la tienes, la adjuntas después desde la lista.'
              : 'La boleta, nota de venta o recibo. Si todavía no lo tienes, lo adjuntas después desde la lista.'
          }
        >
          <ElegirArchivo
            ref={campoFactura}
            id="ocd-factura"
            name="factura"
            accept={ACEPTA_PDF}
            hastaMb={20}
            disabled={enviando}
            aviso={detector.aviso}
            estado={conFactura ? detector.leyendo : null}
            onChange={(e) => {
              const archivo = e.target.files?.[0]
              // Uno vacío no pide su número ni su fecha: primero se cambia.
              setHayFactura(Boolean(archivo && archivo.size > 0))
              limpiar()
              // Lo leído del archivo anterior se va con él; lo escrito a mano se queda.
              datosFactura.soltarLeido()
              // El comprobante sin factura también se revisa, pero no se lee.
              void detector.leer(archivo, !conFactura).then(datosFactura.completar)
            }}
          />
        </Campo>
        {conFactura && hayFactura && !detector.aviso && (
          <div className="grid gap-4 sm:grid-cols-2">
            <CamposDeLaFactura id="ocd-factura" datos={datosFactura} requerido disabled={enviando} />
          </div>
        )}
        {conFactura && (
          <AvisoFacturaDeLaOrden
            lectura={detector.lectura}
            total={montos.total > 0 ? montos.total : null}
            moneda={divisa}
            anotada={datosFactura.numero}
          />
        )}

        {sinRevision.length > 0 && (
          <>
            {sinRevision.map((r) => (
              <input key={r.requerimiento_id} type="hidden" name="rq_sin_revision" value={r.requerimiento_id} />
            ))}
            <MotivoParaSeguir
              falta={
                <>
                  Almacén todavía no revisa el stock {sinRevision.length === 1 ? 'del' : 'de'}{' '}
                  {sinRevision.map((r, i) => (
                    <Fragment key={r.requerimiento_id}>
                      {i > 0 && (i === sinRevision.length - 1 ? ' y ' : ', ')}
                      <span className="tabular whitespace-nowrap">{r.requerimiento}</span>
                    </Fragment>
                  ))}
                  , y ya pasó el plazo que tenía para hacerlo.
                </>
              }
              espera="Almacén"
              luego="la orden llega a Gerencia marcada «sin revisión de stock» y Almacén recibe el aviso para revisar lo que tenía."
              ejemplo="Ej.: el área lo necesita hoy"
              error={delMotivo ? (error ?? undefined) : undefined}
              idCampo="ocd-motivo-para-seguir"
            />
          </>
        )}
        <PieDeVentana error={delMotivo || porEscribir.length > 0 ? null : error} enviando={enviando} alCancelar={alCancelar} texto="Emitir orden de compra" disabled={!proveedorId || !listas} />
      </form>
      {altaDeMaterial && (
        <VentanaMaterialNuevo
          abierta={altaPara !== null}
          alCerrar={() => setAltaPara(null)}
          vez={vezAlta}
          catalogos={altaDeMaterial}
          sugerido={sugeridoAlta}
          alCrear={materialDadoDeAlta}
        />
      )}
    </>
  )
}

/**
 * Lo que suma la línea, en su propio renglón para no descuadrar los campos:
 * su importe sin IGV y, si el precio se escribió con IGV, lo que cobra el
 * proveedor y el precio sin IGV que sacó el sistema.
 */
function ImporteDeLaLinea({ linea, conFactura, divisa }: { linea: { cantidad: string; precio: string; conIgv: boolean }; conFactura: boolean; divisa: 'PEN' | 'USD' }) {
  if (!(Number(linea.cantidad) > 0) || !precioValido(linea.precio)) return null
  const cuenta = { cantidad: linea.cantidad, precio: linea.precio, conIgv: linea.conIgv }
  const importe = formatoMoneda(importeDeLinea(cuenta, conFactura), divisa)
  let texto: ReactNode
  if (!conFactura) {
    texto = <>Importe <span className="tabular font-medium text-texto">{importe}</span> · sin factura, es el precio final</>
  } else if (linea.conIgv) {
    texto = (
      <>
        Importe sin IGV <span className="tabular font-medium text-texto">{importe}</span> · con IGV{' '}
        <span className="tabular font-medium text-texto">{formatoMoneda(importeDeLinea(cuenta, false), divisa)}</span> · precio sin IGV{' '}
        <span className="tabular">{precioUnitario(precioSinIgv(linea.precio), divisa)}</span>
      </>
    )
  } else {
    texto = <>Importe sin IGV <span className="tabular font-medium text-texto">{importe}</span></>
  }
  return (
    <p className="text-xs text-texto-suave sm:order-2 sm:col-span-4" data-importe-de-la-linea>
      {texto}
    </p>
  )
}

/**
 * A quién se le compró el material de la línea (pedido de StudioGRCI,
 * 2026-12-22). Mientras la orden no tiene proveedor, se elige desde aquí.
 */
function ProveedorDeLaLinea({ proveedor, sinLeer, elegido, enElPadron, alElegir }: {
  proveedor: ProveedorDelMaterial | null
  /** La lectura falló: se dice, para que no parezca que nunca se compró. */
  sinLeer: boolean
  /** El de la orden, o vacío. */
  elegido: string
  enElPadron: ProveedorParaCompra | undefined
  alElegir: (p: ProveedorParaCompra) => void
}) {
  const linea = useRef<HTMLParagraphElement>(null)
  if (sinLeer) {
    return (
      <p className="text-xs text-texto-suave sm:order-2 sm:col-span-4" data-proveedor-sin-leer="">
        No se pudo leer a quién se le compra este material. Elige el proveedor arriba.
      </p>
    )
  }
  if (!proveedor) return null
  return (
    <p ref={linea} tabIndex={-1} className="text-xs text-texto-suave outline-none sm:order-2 sm:col-span-4" data-proveedor-de-la-linea>
      Proveedor: <span className="font-medium text-texto">{proveedor.nombre}</span> · {deDondeSaleElProveedor(proveedor)}
      {enElPadron && elegido === enElPadron.id && ' · es el de esta orden'}
      {enElPadron && !elegido && (
        <>
          {' '}
          <button
            type="button"
            className="ml-1 inline-flex min-h-11 items-center px-1 font-medium text-acento underline-offset-2 hover:underline md:min-h-0 pointer-coarse:min-h-11"
            aria-label={`Elegir a ${proveedor.nombre} como proveedor de la orden`}
            onClick={() => {
              alElegir(enElPadron)
              // El botón se va al elegirlo: el cursor se queda en su línea, que ahora dice que es el de la orden.
              linea.current?.focus()
            }}
          >
            Elegirlo para esta orden
          </button>
        </>
      )}
    </p>
  )
}
