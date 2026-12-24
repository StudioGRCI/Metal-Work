import Link from 'next/link'
import { redirect } from 'next/navigation'
import { ArrowUpFromLine, ShoppingCart } from 'lucide-react'

import { EncabezadoPagina } from '@/components/estructura/encabezado-pagina'
import { IrALaTarjetaDelAviso } from '@/components/estructura/ir-a-la-tarjeta-del-aviso'
import { Vistas } from '@/components/estructura/vistas'
import { DiasEnEspera } from '@/components/ui/dias-en-espera'
import { EnlaceBoton } from '@/components/ui/enlace-boton'
import { Insignia } from '@/components/ui/etiqueta-estado'
import { Recorrido } from '@/components/ui/recorrido'
import { AccionesDeFila, SinDatos, TD, TH, TR, Tabla, TablaCabecera } from '@/components/ui/tabla'
import { Tarjeta } from '@/components/ui/tarjeta'
import { HistorialDeCorrecciones } from '@/components/correcciones/historial'
import { catalogoDeAlmacen, catalogoDePlanta, insumosDeOficina, type MaterialParaConteo } from '@/lib/datos/atencion-materiales'
import { notasAbiertasParaAlmacen } from '@/lib/datos/conformidad'
import { correccionesDe, type CorreccionVista } from '@/lib/datos/correcciones'
import { insumosPorSacarDelKardex, type InsumoPorSacar } from '@/lib/datos/kardex'
import { catalogosDeMateriales } from '@/lib/datos/materiales'
import { metradoDeRequerimientos, type MetradoDelInsumo } from '@/lib/datos/metrado-rq'
import { proveedoresParaCompra, type ProveedorParaCompra } from '@/lib/datos/proveedores'
import { conSuProveedor } from '@/lib/datos/proveedores-de-materiales'
import { recorridoDeRequerimientos } from '@/lib/datos/recorrido'
import { compraConUnidadPorConfirmar, esperasDeRequerimientos, reglasDeMateriales, type EsperaDelRequerimiento } from '@/lib/datos/reglas-entre-areas'
import { cargarRequerimientos, catalogoParaRequerimiento, type MaterialParaRequerimiento, type RequerimientoListado } from '@/lib/datos/requerimientos'
import { stockEnAlmacen, type MaterialEnStock } from '@/lib/datos/stock-almacen'
import { loQueNoLlego } from '@/lib/dominio/cuenta-del-insumo'
import { ESTADO_METRADO, FRENO_DEL_RQ, frenaElRq, frenoDelRq, listaDeItems, queFaltaDelFreno } from '@/lib/dominio/metrado-rq'
import {
  enlaceAlPrestamo,
  esperaReposicion,
  esGastoOperativo,
  estadoDelRequerimiento,
  ETAPA_AVANCE_RQ,
  GASTO_OPERATIVO,
  laCompraQuedoCorta,
  leTocaAtender,
  LLEGO_AL_ALMACEN,
  loTieneQuienAtiende,
  partesDelInsumo,
  quienAtiende,
  tipoDeRequerimiento,
  yaLlegoTodo,
  type CompraDe,
} from '@/lib/dominio/requerimientos'
import { REGLAS_DE_MATERIALES } from '@/lib/dominio/seguir-sin-esperar'
import { describirRecorridoDelRequerimiento, type PasoDelRecorrido, type PasoDescrito } from '@/lib/dominio/recorrido'
import { cantidad, fecha, fechaHora } from '@/lib/format'
import { pideMaterialPorOt } from '@/lib/dominio/acceso-orden'
import { compraComoLogistica, exigirPermiso, puede } from '@/lib/sesion'

import type { CatalogosDeAlta } from '@/app/(app)/compras/ordenes/nuevo-material'
import { AvanceDelRequerimiento, CompraDelInsumo, EntregaDelInsumo, MaterialDelInsumo } from '../avance'
import { ConAvisos } from './avisos'
import { NotasDeLasEntregas } from './notas-de-entregas'
import { AvisoDeLasNotas } from './responder-nota'
import { EntregarConFaltante, PasoRequerimiento, RevisarStock, type InsumoSinLlegar, type StockDelSistema } from './controles'
import { PorComprar, type GrupoPorComprar } from './por-comprar'

export const metadata = { title: 'Atención de requerimiento' }

const VISTAS = [
  { valor: 'abiertos', titulo: 'Por atender' },
  { valor: 'comprar', titulo: 'Por comprar' },
  { valor: 'todos', titulo: 'Historial' },
] as const

const TITULO_POR_COMPRAR: Record<string, { titulo: string; descripcion: string }> = {
  OPERACION: {
    titulo: 'Por comprar · requerimientos de operación',
    descripcion:
      'Lo que Almacén no tiene de cada RQ. Marca lo de uno o varios RQ que le compras al mismo proveedor y genera una sola orden: cada insumo sigue con su RQ y su código interno.',
  },
  ADMINISTRACION: {
    titulo: 'Por comprar · requerimientos de Administración',
    descripcion:
      'Lo que Almacén no tiene de cada RQA. Marca lo de uno o varios que le compras al mismo proveedor y genera una sola orden: cada insumo sigue con su RQA y su código interno.',
  },
}

/**
 * La bandeja que comparten Almacén, Logística y la administradora. Cada RQ
 * muestra el botón del paso que le toca a quien mira: Almacén revisa el stock
 * insumo por insumo y entrega; quien compra hace la OC de lo que falta.
 * Supervisión entra solo a ver qué está listo.
 */
export default async function PaginaAtencion({ searchParams }: PageProps<'/requerimientos/atencion'>) {
  const perfil = await exigirPermiso([
    'almacen.recibir',
    'almacen.despachar',
    'compras.crear',
    'requerimientos.administracion',
    'requerimientos.ver',
  ])
  // El colaborador de Diseño pide por OT y no sigue el trayecto del material
  // (observaciones de los colaboradores, 2026-12-07): vuelve a su lista de OT.
  if (pideMaterialPorOt(perfil)) redirect('/requerimientos')
  const { recibe, despacha, compraDe } = quienAtiende(perfil)
  const compra = compraDe.OPERACION || compraDe.ADMINISTRACION
  const params = await searchParams
  const vista = params.vista === 'todos' ? 'todos' : params.vista === 'comprar' && compra ? 'comprar' : 'abiertos'
  const preseleccion = typeof params.rq === 'string' ? params.rq : null
  // Con la regla 15 en espera, Almacén ve también el pedido que Requerimientos
  // no valida: lo revisa sin esperar cuando pasan sus días hábiles (entrega 4).
  const reglasMat = recibe ? await reglasDeMateriales() : null
  const conPedidos = recibe && reglasMat !== null && reglasMat[REGLAS_DE_MATERIALES.pedidoSinValidar].modo !== 'FRENA'
  // Logística genera la OC desde aquí: necesita el padrón y el catálogo de Almacén.
  const [{ requerimientos, sinEntregado }, proveedores, materiales, catalogoDeAlta, notas] = await Promise.all([
    // Con lo entregado de cada insumo: Almacén ve qué falta entregar de cada RQ
    // (plan 2, entrega 2.1). Si eso no se pudo leer, la bandeja sigue sin las
    // cifras y lo dice, como el metrado y el recorrido.
    cargarRequerimientos({ soloAbiertos: vista !== 'todos', sinPedidos: !conPedidos, conEntregado: true }).then(
      (requerimientos) => ({ requerimientos, sinEntregado: false }),
      async (e: unknown) => {
        console.error('Atención: no se pudo leer lo entregado de cada insumo.', e)
        return { requerimientos: await cargarRequerimientos({ soloAbiertos: vista !== 'todos', sinPedidos: !conPedidos }), sinEntregado: true }
      },
    ),
    // Cada uno elige de su padrón (decisión D6): Logística, de los suyos; la
    // administradora, de la base de Administración; ADMIN, de todos.
    compra
      ? proveedoresParaCompra(perfil.rol.codigo === 'ADMIN' ? undefined : compraComoLogistica(perfil) ? 'logistica' : 'oficina')
      : Promise.resolve([]),
    // Y cada uno compra de su base (pedido 24): Logística, del catálogo de
    // planta; la administradora, de los insumos de oficina.
    !compra
      ? Promise.resolve([])
      : // Con la regla 20 avisando, también lo que tiene la unidad por confirmar (entrega 4).
        conSuProveedor(
          compraConUnidadPorConfirmar().then((conUnidadPorConfirmar) =>
            perfil.rol.codigo === 'ADMIN'
              ? catalogoDeAlmacen({ conUnidadPorConfirmar })
              : compraComoLogistica(perfil)
                ? catalogoDePlanta({ conUnidadPorConfirmar })
                : insumosDeOficina({ conUnidadPorConfirmar }),
          ),
        ),
    // Quien compra como Logística da de alta ahí mismo el material que no está en el
    // catálogo; la administradora no (el de su RQ lo resuelve Almacén).
    compra && compraComoLogistica(perfil)
      ? catalogosDeMateriales().catch((e: unknown) => {
          console.error('Atención: no se pudieron leer las categorías y unidades para dar de alta un material.', e)
          return 'fallo' as const
        })
      : Promise.resolve(null),
    // Las notas abiertas de las entregas: quien pidió dice que una salida no
    // llegó o llegó incompleta (plan 2, entrega 2.2). Las ve Almacén arriba.
    recibe || despacha
      ? notasAbiertasParaAlmacen().catch((e: unknown) => {
          console.error('Atención: no se pudieron leer las notas de las entregas.', e)
          return null
        })
      : Promise.resolve([]),
  ])
  const altaDeMaterial = catalogoDeAlta && catalogoDeAlta !== 'fallo' ? catalogoDeAlta : null
  // Lo que cada RQ espera de otra área (reglas 15 y 17, entrega 4): desde qué
  // día se sigue sin esperar y si ya se siguió. Si no se pudo leer, la bandeja
  // sigue como antes, sin ofrecerlo; la base frena igual.
  const esperasLeidas = await esperasDeRequerimientos(
    requerimientos
      .filter((r) => r.estado === 'PEDIDO' || r.estado === 'POR_ATENDER' || (r.estado === 'EN_ATENCION' && !r.revision_stock_en) || (!r.validado_en && r.estado !== 'ANULADO' && r.estado !== 'ENTREGADO'))
      .map((r) => r.id),
  )
  const esperas = esperasLeidas ?? new Map<string, EsperaDelRequerimiento[]>()
  const esperaDe = (r: RequerimientoListado, regla: string) => esperas.get(r.id)?.find((e) => e.regla === regla)
  // Lo que Almacén revisa hoy: lo por atender, el pedido que ya esperó la
  // validación y el RQ que quien compra ya compra sin su revisión.
  const seRevisa = (r: RequerimientoListado) =>
    recibe &&
    (r.estado === 'POR_ATENDER' ||
      (r.estado === 'PEDIDO' && Boolean(r.area_id) && Boolean(esperaDe(r, REGLAS_DE_MATERIALES.pedidoSinValidar)?.puedeSeguir)) ||
      (r.estado === 'EN_ATENCION' && !r.revision_stock_en && Boolean(esperaDe(r, REGLAS_DE_MATERIALES.comprarSinRevision)?.siguio)))
  // Almacén asocia o da de alta el material nuevo al revisar el stock: el catálogo
  // solo se carga si hay alguno por revisar.
  const hayNuevos = requerimientos.some((r) => seRevisa(r) && r.lineas.some((l) => l.material_nuevo && !l.material_id))
  // Al revisar el stock, Almacén ve al lado de cada insumo lo que dice el
  // sistema: cuánto está libre y cuánto ya es de otros códigos internos (DKS,
  // 2026-10-20). Solo de los materiales de los RQ que esperan esa revisión; si
  // hay un material nuevo por asociar, de todos, para ver el del que elija.
  const porRevisar = recibe
    ? [...new Set(requerimientos.flatMap((r) => (seRevisa(r) ? r.lineas.flatMap((l) => (l.material_id ? [l.material_id] : [])) : [])))]
    : []
  // «Entregado» pide antes la salida del kardex de cada insumo: a quien despacha
  // se le dice cuántos faltan en cada RQ listo.
  const listos = despacha ? requerimientos.filter((r) => r.estado === 'LISTO_EN_ALMACEN').map((r) => r.id) : []
  const [catalogo, correcciones, stock, porSacar, metradoLeido, recorridos] = await Promise.all([
    hayNuevos ? catalogoParaRequerimiento() : Promise.resolve<MaterialParaRequerimiento[]>([]),
    correccionesDe('REQUERIMIENTO', requerimientos.map((r) => r.id)),
    stockDelSistema(hayNuevos ? null : porRevisar),
    insumosPorSacarDelKardex(listos),
    // Lo que se pasa del metrado de Diseño espera el visto de Requerimientos: Almacén no lo revisa y
    // Logística no lo compra. Si no se pudo leer, la base igual lo frena al enviar.
    metradoDeRequerimientos(requerimientos.map((r) => r.id)).catch((e: unknown) => {
      console.error('Atención: no se pudo leer el metrado de Diseño.', e)
      return null
    }),
    // El recorrido de cada RQ: quién tiene cada abierto y desde cuándo, con los
    // días que cuenta la base (fecha de Lima), y los pasos que se pliegan en su
    // fila (plan 2, entrega 2.1). Sin eso la bandeja sigue: solo sin la insignia
    // de días ni el recorrido.
    recorridoDeRequerimientos(requerimientos.map((r) => r.id)).catch(
      (e: unknown) => {
        console.error('Atención: no se pudo leer el recorrido de los requerimientos (días en espera y pasos).', e)
        return null
      },
    ),
  ])
  const espera = new Map<string, PasoDelRecorrido>()
  for (const [id, pasos] of recorridos ?? []) {
    const ahora = pasos.find((p) => p.situacion === 'AHORA')
    if (ahora) espera.set(id, ahora)
  }
  const metrado = metradoLeido ?? new Map<string, MetradoDelInsumo>()
  const stockDelCatalogo = stock === 'no_se_pudo' ? null : hayNuevos ? Object.fromEntries([...stock].map(([id, m]) => [id, sistemaDe(m)])) : {}

  // Le toca lo que hoy tiene su puesto según el recorrido del RQ (DKS,
  // 2026-11-26), por la clave de su espera: lo que espera a Gerencia, al
  // conductor o al área no cuenta como suyo aunque después pase por él. Sin el recorrido, la regla de antes: el que
  // espera el sustento o el visto de Requerimientos todavía no le toca a Almacén.
  const suyo = (r: RequerimientoListado) => loTieneQuienAtiende(espera.get(r.id)?.espera, r, { recibe, despacha, compraDe }, perfil.area_id ?? null)
  const leToca = (r: RequerimientoListado) =>
    recorridos === null ? leTocaAtender(r, { recibe, despacha, compraDe }) && !frenoDelRq(r, metrado) : suyo(r)
  const meToca = requerimientos.filter(leToca).length
  // Las notas que quien mira puede cerrar suman en «Te toca», como en el globo (`notas_por_responder`).
  const porResponder = (notas ?? []).filter((n) => n.puedeAtender).length
  // En qué grupo va cada RQ de «Por atender», para leer el orden (`data-grupo`).
  const grupoDe = new Map<string, string>()
  if (vista === 'abiertos') {
    const orden = (r: RequerimientoListado) => (leToca(r) ? 0 : frenoDelRq(r, metrado) ? 2 : 1)
    // Arriba lo que hoy tiene el puesto de quien mira (Almacén, Logística o la
    // administradora, según su recorrido), después lo demás y al final lo frenado
    // por el metrado; en cada grupo, el que más espera arriba (plan 0): desde que
    // lo tiene quien lo tiene. Sin el recorrido queda el orden de antes.
    const desde = (r: RequerimientoListado) => {
      const en = espera.get(r.id)?.en
      return en ? Date.parse(en) : Number.POSITIVE_INFINITY
    }
    requerimientos.sort((a, b) => orden(a) - orden(b) || desde(a) - desde(b))
    for (const r of requerimientos) grupoDe.set(r.id, String(orden(r)))
  }
  const grupos = compra ? insumosPorComprar(requerimientos, compraDe, metrado, espera, esperas) : []
  const porComprar = grupos.reduce((suma, g) => suma + g.insumos.length, 0)
  // Lo ya pedido se compra con su material aunque después haya salido de la base
  // de oficina: sin él la orden lo traía vacío y no dejaba emitir.
  const enLaBase = new Set(materiales.map((m) => m.id))
  const fueraDeLaBase = new Set(grupos.flatMap((g) => g.insumos.flatMap((i) => (i.material_id && !enLaBase.has(i.material_id) ? [i.material_id] : []))))
  const pedidosDeAntes =
    fueraDeLaBase.size === 0
      ? []
      : await conSuProveedor(
          compraConUnidadPorConfirmar()
            .then((conUnidadPorConfirmar) => catalogoDeAlmacen({ conUnidadPorConfirmar }))
            .then((todos) => todos.filter((m) => fueraDeLaBase.has(m.id))),
        )
  const paraComprar = compra
    ? {
        proveedores,
        materiales: [...materiales, ...pedidosDeAntes],
        // La administradora registra en su base (`proveedores.oficina`).
        puedeRegistrarProveedor: puede(perfil, compraComoLogistica(perfil) ? 'proveedores.editar' : ['proveedores.editar', 'proveedores.oficina']),
        altaDeMaterial,
      }
    : null
  const cuenta = { abiertos: requerimientos.length, comprar: porComprar, todos: requerimientos.length }

  return (
    <>
      <EncabezadoPagina
        titulo="Atención de requerimiento"
        ayuda="Cada requerimiento pasa primero por Almacén, insumo por insumo: lo que tiene lo separa y solo lo que falta se compra. Lo de operación lo compra Logística; lo de Administración, la administradora. Cuando llega, Almacén lo recepciona y lo entrega."
        migas={[{ titulo: 'Requerimientos', ruta: '/requerimientos' }, { titulo: 'Atención' }]}
      />
      {/* El aviso o el pendiente llega con `#rq-<id>`: trae esa fila a la vista y le da el cursor. */}
      <IrALaTarjetaDelAviso siNoEsta="El requerimiento del aviso no está en lo que se ve aquí: ya se atendió, se anuló o pasó a otra etapa. Míralo en las otras pestañas." />

      {/* 20 px entre bloques, como dice la escala de la skill diseno (iban a 12). */}
      <div className="space-y-5">
      <Vistas
        etiqueta="Vista"
        vistas={VISTAS.filter((v) => v.valor !== 'comprar' || compra).map((v) => ({
          clave: v.valor,
          titulo: v.titulo,
          href: v.valor === 'abiertos' ? '/requerimientos/atencion' : `/requerimientos/atencion?vista=${v.valor}`,
          activa: vista === v.valor,
          cuenta: vista === v.valor || v.valor === 'comprar' ? cuenta[v.valor] : undefined,
        }))}
      >
        {vista === 'abiertos' && (requerimientos.length > 0 || porResponder > 0) && (recibe || despacha || compra) && (
          <p className="text-sm text-texto-suave sm:ml-auto" data-esperan-por-ti={recorridos === null ? undefined : meToca + porResponder}>
            {recorridos === null ? 'No se pudo contar cuántos esperan por ti.' : loQueTeToca(meToca, porResponder)}
          </p>
        )}
      </Vistas>
      {esperasLeidas === null && (
        <p role="status" className="text-sm text-aviso" data-esperas-sin-leer>
          No se pudo leer qué requerimientos esperan a otra área: hoy no se ofrece seguir sin esperar ni se marca «Sin revisión de stock». Vuelve a cargar la pantalla en un rato.
        </p>
      )}

      {metradoLeido === null && requerimientos.length > 0 && (
        <p role="status" className="rounded-[var(--radius-base)] border border-aviso bg-aviso-suave px-3 py-2 text-sm text-texto" data-metrado-sin-leer>
          No se pudo leer el metrado de Diseño. Si un requerimiento se pasa del metrado, el sistema no deja revisarlo ni comprarlo y
          dice por qué. Vuelve a cargar la pantalla en un momento.
        </p>
      )}

      {sinEntregado && requerimientos.length > 0 && (
        <p role="status" className="rounded-[var(--radius-base)] border border-aviso bg-aviso-suave px-3 py-2 text-sm text-texto" data-entregado-sin-leer>
          No se pudo leer lo entregado de cada insumo: la lista sigue sin las cifras de lo entregado, lo separado y lo que falta. Vuelve a
          cargar la pantalla en un momento.
        </p>
      )}

      {recorridos === null && requerimientos.length > 0 && (
        <p role="status" className="rounded-[var(--radius-base)] border border-aviso bg-aviso-suave px-3 py-2 text-sm text-texto" data-dias-sin-leer>
          No se pudo leer el recorrido de los requerimientos: la lista sigue sin los días que lleva esperando cada uno, sin ordenarse por
          antigüedad y sin su recorrido. Vuelve a cargar la pantalla en un momento.
        </p>
      )}

      {notas === null && (
        <p role="status" className="rounded-[var(--radius-base)] border border-aviso bg-aviso-suave px-3 py-2 text-sm text-texto" data-notas-sin-leer>
          No se pudieron leer las notas de las entregas: si quien pidió anotó que algo no llegó, no se ve aquí. Vuelve a cargar la pantalla en
          un momento.
        </p>
      )}

      {(recibe || despacha) && <AvisoDeLasNotas />}
      {vista !== 'comprar' && notas && <NotasDeLasEntregas notas={notas} />}

      {vista === 'comprar' && paraComprar ? (
        <>
          {catalogoDeAlta === 'fallo' && (
            <p role="status" className="mb-4 text-sm text-aviso">
              No se pudieron leer las categorías y unidades para dar de alta un material: recarga la pantalla.
            </p>
          )}
          {grupos.length > 0 && paraComprar.materiales.some((m) => m.proveedorSinLeer) && (
            <p role="status" className="mb-4 rounded-[var(--radius-base)] bg-aviso-suave p-3 text-sm text-texto" data-sin-proveedores="">
              No se pudo leer a quién se le compra cada material: la lista sigue sin su proveedor. Recarga la pantalla para verlo.
            </p>
          )}
          <PorComprar grupos={grupos} preseleccion={preseleccion} {...paraComprar} />
        </>
      ) : (
        <ConAvisos>
          <Tarjeta className="overflow-hidden">
            {/* En el teléfono cada RQ es una ficha, una celda debajo de otra: la
                tabla medía 681 px en una tarjeta de 356 y las acciones (revisar,
                la salida del kardex, «Entregado») quedaban fuera de la pantalla
                sin que nada lo dijera. Desde la entrega 4 del plan de orden y
                diseño es la lista común (`apilada`) y no una a mano. */}
            <Tabla apilada>
              <TablaCabecera>
                <tr>
                  <TH>Requerimiento</TH>
                  {/* Lo que se pide es lo que se lee: entre 768 y 1279 px le quedaba en 129 px. */}
                  <TH className="md:min-w-44">Insumos</TH>
                  <TH>En qué va</TH>
                  {/* El ancho, solo para quien atiende y desde 1280: a quien consulta le dejaba una
                      columna vacía, y entre 768 y 1279 los 256 px fijos dejaban los insumos en 129 px
                      para un solo botón. Ahí la columna toma lo que pide su botón más ancho. */}
                  <TH className={`text-right md:pl-0 xl:pl-3 ${recibe || despacha ? 'xl:w-96' : compra ? 'xl:w-80' : ''}`}>
                    <span className="sr-only">Acciones</span>
                  </TH>
                </tr>
              </TablaCabecera>
              <tbody>
                {requerimientos.length === 0 ? (
                  <SinDatos
                    titulo={vista === 'abiertos' ? 'Nada por atender' : 'Todavía no hay requerimientos'}
                    descripcion="Cuando se registre un requerimiento, aparece aquí y te llega un aviso."
                  />
                ) : (
                  requerimientos.map((r) => (
                    <Fila
                      key={r.id}
                      rq={r}
                      recibe={recibe}
                      despacha={despacha}
                      compra={compraDe[tipoDeRequerimiento(r)]}
                      paraComprar={paraComprar}
                      catalogo={catalogo}
                      stock={stock}
                      stockDelCatalogo={stockDelCatalogo}
                      porSacar={porSacar === null ? null : porSacar[r.id] ?? []}
                      correcciones={correcciones.get(r.id)}
                      metrado={metrado}
                      espera={espera.get(r.id)}
                      recorrido={recorridos ? describirRecorridoDelRequerimiento(recorridos.get(r.id) ?? []) : undefined}
                      grupo={grupoDe.get(r.id)}
                      esperas={esperas.get(r.id)}
                      seRevisa={seRevisa(r)}
                    />
                  ))
                )}
              </tbody>
            </Tabla>
          </Tarjeta>
        </ConAvisos>
      )}
      </div>
    </>
  )
}

/**
 * El stock que dice el sistema de los materiales por revisar (`null`: de todos).
 * Si no se pudo leer, la revisión sigue —Almacén cuenta lo que tiene— y la
 * ventana lo dice; la causa queda en el registro del servidor.
 */
async function stockDelSistema(materiales: string[] | null): Promise<Map<string, MaterialEnStock> | 'no_se_pudo'> {
  if (materiales?.length === 0) return new Map()
  try {
    return new Map((await stockEnAlmacen(materiales ?? undefined)).map((m) => [m.material_id, m]))
  } catch (error) {
    console.error('Revisar stock: no se pudo leer el stock de Almacén.', error)
    return 'no_se_pudo'
  }
}

/** «Te toca» de la bandeja: los RQ que esperan a quien mira y las notas de las entregas que puede cerrar. */
function loQueTeToca(rq: number, notas: number) {
  const deRq = `${rq} ${rq === 1 ? 'espera' : 'esperan'} por ti`
  const deNotas = `${notas} ${notas === 1 ? 'nota de entrega' : 'notas de entrega'} por responder`
  if (notas === 0) return rq === 0 ? 'Ninguno espera por ti.' : `${deRq}.`
  return rq === 0 ? `${deNotas}.` : `${deRq} y ${deNotas}.`
}

function sistemaDe(m: MaterialEnStock): StockDelSistema {
  return {
    existencia: m.existencia,
    libre: m.libre,
    reservado_ot: m.reservado_ot,
    unidad: m.unidad,
    codigos: m.por_codigo,
  }
}

/** Lo que dice el sistema de un insumo: nada si es un material nuevo, cero si su material no tiene kardex. */
function sistemaDelInsumo(
  l: RequerimientoListado['lineas'][number],
  stock: Map<string, MaterialEnStock> | 'no_se_pudo',
): StockDelSistema | 'no_se_pudo' | null {
  if (!l.material_id) return null
  if (stock === 'no_se_pudo') return 'no_se_pudo'
  const m = stock.get(l.material_id)
  return m ? sistemaDe(m) : { existencia: 0, libre: 0, reservado_ot: 0, unidad: l.unidad, codigos: [] }
}

/** Lo que falta comprar de un insumo: todo si Almacén no lo revisó, o lo que no tenía. */
function faltaComprar(l: RequerimientoListado['lineas'][number]) {
  return l.en_stock === null || l.en_stock < l.cantidad
}

/**
 * Los insumos que esperan su compra, por tipo de RQ: los de los RQ que Almacén
 * ya revisó, que no tenía completos y que no van en una OC viva. Solo los del
 * tipo que compra quien mira.
 */
function insumosPorComprar(
  requerimientos: RequerimientoListado[],
  compraDe: CompraDe,
  metrado: Map<string, MetradoDelInsumo>,
  espera: Map<string, PasoDelRecorrido>,
  esperas: Map<string, EsperaDelRequerimiento[]>,
): GrupoPorComprar[] {
  // El RQ que Almacén no revisó y ya esperó sus días hábiles (regla 17): se
  // compra entero, con el motivo de quien compra en la orden.
  const sinRevision = (r: RequerimientoListado) =>
    r.estado === 'POR_ATENDER' && Boolean(esperas.get(r.id)?.find((e) => e.regla === REGLAS_DE_MATERIALES.comprarSinRevision)?.puedeSeguir)
  // El que ya se compró sin esa revisión y Almacén todavía no la hace: lo que
  // quedó sin OC viva (una compra parcial, una OC rechazada) se vuelve a comprar
  // sin motivo, que ya se dio, y sigue marcado.
  const compradoSinRevision = (r: RequerimientoListado) =>
    r.estado === 'EN_ATENCION' && !r.revision_stock_en &&
    Boolean(esperas.get(r.id)?.find((e) => e.regla === REGLAS_DE_MATERIALES.comprarSinRevision)?.siguio)
  const sinAnotar = (r: RequerimientoListado) => sinRevision(r) || compradoSinRevision(r)
  // El que más espera, arriba (plan 0): desde que lo tiene quien compra.
  const desde = (r: RequerimientoListado) => {
    const en = espera.get(r.id)?.en
    return en ? Date.parse(en) : Number.POSITIVE_INFINITY
  }
  return (['OPERACION', 'ADMINISTRACION'] as const)
    .filter((tipo) => compraDe[tipo])
    .map((tipo) => ({
      tipo,
      ...TITULO_POR_COMPRAR[tipo],
      insumos: requerimientos
        .filter((r) => tipoDeRequerimiento(r) === tipo && (r.estado === 'SIN_STOCK' || r.estado === 'EN_ATENCION' || sinRevision(r)))
        .sort((a, b) => desde(a) - desde(b))
        .flatMap((r) =>
          r.lineas
            // Lo que se pasa del metrado sin el visto de Requerimientos no va en una OC (la base lo rechaza).
            .filter((l) => (sinAnotar(r) ? l.en_stock === null : l.en_stock !== null && l.en_stock < l.cantidad) && (!l.orden_compra || l.compra_rechazada) && !frenaElRq(metrado.get(l.id)?.estado))
            .map((l) => ({
              id: l.id,
              requerimiento_id: r.id,
              requerimiento: r.numero,
              area: r.area,
              codigo_interno: r.codigo_interno,
              descripcion: l.descripcion,
              falta: Math.round((l.cantidad - (l.en_stock ?? 0)) * 1000) / 1000,
              unidad: l.unidad,
              material_id: l.material_id,
              material: l.material_nombre ?? l.descripcion,
              codigo_material: l.material_codigo,
              fecha_requerida: r.fecha_requerida,
              dias: espera.get(r.id)?.dias ?? null,
              desde: espera.get(r.id)?.en ?? null,
              sinRevision: sinRevision(r),
              sinRevisionDeStock: sinAnotar(r),
            })),
        ),
    }))
}

type ParaComprar = { proveedores: ProveedorParaCompra[]; materiales: MaterialParaConteo[]; puedeRegistrarProveedor: boolean; altaDeMaterial: CatalogosDeAlta | null }

function Fila({
  rq,
  recibe,
  despacha,
  compra,
  paraComprar,
  catalogo,
  stock,
  stockDelCatalogo,
  porSacar,
  correcciones,
  metrado,
  espera,
  recorrido,
  grupo,
  esperas,
  seRevisa,
}: {
  rq: RequerimientoListado
  recibe: boolean
  despacha: boolean
  compra: boolean
  paraComprar: ParaComprar | null
  /** El catálogo de Almacén para asociar los materiales nuevos al revisar el stock. */
  catalogo: MaterialParaRequerimiento[]
  /** Lo que dice el sistema de los materiales por revisar. */
  stock: Map<string, MaterialEnStock> | 'no_se_pudo'
  /** El de cada material del catálogo con kardex, para el material nuevo que Almacén asocie; vacío si no se pudo leer. */
  stockDelCatalogo: Record<string, StockDelSistema> | null
  /** Insumos de este RQ que falta sacar del kardex; `null` si no se pudo leer. */
  porSacar: InsumoPorSacar[] | null
  correcciones: CorreccionVista[] | undefined
  metrado: Map<string, MetradoDelInsumo>
  /** Quién lo tiene ahora, desde cuándo y hace cuántos días (del recorrido); nada si no se pudo leer o ya no lo tiene nadie. */
  espera: PasoDelRecorrido | undefined
  /** Los pasos del RQ en palabras; nada si no se pudo leer (lo dice el aviso de arriba, una vez). */
  recorrido: PasoDescrito[] | undefined
  /** En «Por atender», su grupo en el orden: le toca / no / frenado, y si lo tiene el puesto de quien mira. */
  grupo?: string
  /** Lo que espera de otra área (reglas 15 y 17): desde qué día se sigue sin esperar y si ya se siguió. */
  esperas: EsperaDelRequerimiento[] | undefined
  /** Si quien mira revisa hoy su stock (`seRevisa` de la página). */
  seRevisa: boolean
}) {
  const sinValidar = esperas?.find((e) => e.regla === REGLAS_DE_MATERIALES.pedidoSinValidar)
  const sinRevision = esperas?.find((e) => e.regla === REGLAS_DE_MATERIALES.comprarSinRevision)
  // Con todo prestado a otro código no hay nada que marcar listo ni que sacar: espera su reposición.
  const partes = rq.lineas.map((l) => partesDelInsumo(l, rq.estado))
  const prestado = esperaReposicion(partes)
  const estado = estadoDelRequerimiento(rq)
  // De lo que falta sacar, lo que está en el almacén: lo prestado entero sale cuando se reponga.
  const porSacarHoy = porSacar?.filter((p) => {
    const i = rq.lineas.findIndex((l) => l.item === p.item)
    return !(partes[i] && partes[i].prestado > 0 && partes[i].recoger === 0)
  }) ?? null
  // Los insumos que se pasan del metrado sin el visto de Requerimientos.
  const frenados = rq.lineas.filter((l) => frenaElRq(metrado.get(l.id)?.estado))
  // Por atender y frenado: la etapa y la insignia dicen quién lo tiene, no «Almacén revisa».
  const freno = frenoDelRq(rq, metrado)
  const enEspera = freno ? FRENO_DEL_RQ[freno.freno] : undefined
  const administracion = rq.tipo === 'ADMINISTRACION'
  const quienCompra = administracion ? 'la administradora' : 'Logística'
  // Quien compra genera la OC mientras el RQ está por comprar o en compra y
  // queda algún insumo que Almacén no tenía completo y sin su OC viva.
  // También el RQ que Almacén no revisó y ya esperó sus días hábiles (regla 17).
  const compraSinRevision = rq.estado === 'POR_ATENDER' && Boolean(sinRevision?.puedeSeguir)
  // Ya se compró sin esa revisión: lo que quedó sin OC viva se vuelve a comprar igual.
  const compradoSinRevision = rq.estado === 'EN_ATENCION' && !rq.revision_stock_en && Boolean(sinRevision?.siguio)
  // Almacén ve aquí su revisión tardía (la de ese RQ comprado sin ella).
  const revisionTardia = seRevisa && !freno && rq.estado === 'EN_ATENCION' && frenados.length === 0
  const generaOc = compra && paraComprar && (rq.estado === 'SIN_STOCK' || rq.estado === 'EN_ATENCION' || compraSinRevision)
    && rq.lineas.some(
      (l) =>
        (l.en_stock === null ? compraSinRevision || compradoSinRevision : faltaComprar(l)) &&
        (!l.orden_compra || l.compra_rechazada) &&
        !frenados.includes(l),
    )
  // «Listo en almacén» le avisa al área que venga: manda solo cuando el sistema dice que ya llegó todo.
  // Antes se puede igual (llegó sin que nadie lo marcara), y su ventana dice qué falta.
  const yaEstaTodo = espera ? espera.espera === 'YA_LLEGO_TODO' : yaLlegoTodo(partes)
  const sinLlegar: InsumoSinLlegar[] = yaEstaTodo
    ? []
    : loQueNoLlego(rq.lineas.map((l, i) => ({ insumo: l, partes: partes[i], yaEsta: LLEGO_AL_ALMACEN.includes(l.etapa ?? '') }))).map(
        ({ insumo: l, cantidad: falta }) => {
          const p = partesDelInsumo(l, rq.estado)
          return {
            item: l.item,
            cantidad: falta,
            unidad: l.unidad,
            descripcion: l.descripcion,
            etapa: p && laCompraQuedoCorta(l, p) ? 'No va en ninguna compra' : (ETAPA_AVANCE_RQ[l.etapa ?? '']?.etiqueta ?? null),
          }
        },
      )
  const pasos = [
    [`Registrado ${fechaHora(rq.creado_en)}`, rq.fecha_requerida ? `se necesita el ${fecha(rq.fecha_requerida)}` : null].filter(Boolean).join(' · '),
    rq.revision_stock_en && rq.estado !== 'LISTO_EN_ALMACEN' && rq.estado !== 'ENTREGADO' ? `Almacén revisó ${fechaHora(rq.revision_stock_en)}` : null,
    rq.nota_almacen ? `Almacén: ${rq.nota_almacen}` : null,
    rq.en_atencion_en ? `${administracion ? 'La administradora' : 'Logística'} compra desde ${fechaHora(rq.en_atencion_en)}` : null,
    rq.nota_logistica ? `${administracion ? 'Administración' : 'Logística'}: ${rq.nota_logistica}` : null,
    rq.listo_en_almacen_en ? `Listo en almacén ${fechaHora(rq.listo_en_almacen_en)}` : null,
    rq.entregado_en ? `Entregado ${fechaHora(rq.entregado_en)}${rq.nota_entrega ? ` · ${rq.nota_entrega}` : ''}` : null,
    // Lo que no salió del kardex y su motivo se leen como en Requerimientos: la
    // etiqueta resaltada, lo que no salió en tono de aviso.
    rq.faltante_al_entregar ? { etiqueta: 'No salió del kardex:', texto: rq.faltante_al_entregar, clase: 'text-aviso', faltante: true } : null,
    rq.motivo_del_faltante ? { etiqueta: 'Motivo:', texto: rq.motivo_del_faltante, clase: 'text-texto', faltante: false } : null,
    rq.motivo_anulacion ? `Anulado: ${rq.motivo_anulacion}` : null,
  ].filter((p): p is string | { etiqueta: string; texto: string; clase: string; faltante: boolean } => Boolean(p))

  return (
    // El ancla de la fila: la salida del kardex vuelve aquí para marcarlo entregado.
    <TR id={`rq-${rq.id}`} data-fila-de={rq.id} className="scroll-mt-20 data-del-aviso:bg-acento-suave" data-grupo={grupo}>
      <TD className="align-top">
        <p className="tabular font-semibold text-texto">
          {rq.numero}
          {administracion && (
            <Insignia tono="acento" className="ml-2 align-middle">
              Administración
            </Insignia>
          )}
          {esGastoOperativo(rq) && (
            <Insignia tono={GASTO_OPERATIVO.tono} title={GASTO_OPERATIVO.descripcion} className="ml-2 align-middle" data-gasto-operativo>
              {GASTO_OPERATIVO.etiqueta}
            </Insignia>
          )}
        </p>
        <p className="text-xs text-texto">
          {rq.area} · <span className="tabular">{rq.codigo_interno}</span>
        </p>
        <p className="mt-1 max-w-sm text-xs text-texto-suave">{rq.justificacion}</p>
        <HistorialDeCorrecciones correcciones={correcciones} />
      </TD>
      <TD className="align-top" data-rotulo="Insumos">
        <ul className="space-y-1 text-xs">
          {rq.lineas.map((l) => (
            <li key={l.item}>
              <span className="tabular font-medium text-texto">
                {cantidad(l.cantidad)} {l.unidad}
              </span>{' '}
              <span className="text-texto">{l.descripcion}</span>
              <span className="block text-xs text-texto-suave">
                <MaterialDelInsumo linea={l} />
                {l.categoria}
                <CompraDelInsumo linea={l} estadoRq={rq.estado} />
                {l.sin_salida !== null && (
                  <>
                    {' · '}
                    <span className="font-medium text-aviso">
                      No salió del kardex: {cantidad(l.sin_salida)} {l.unidad}
                    </span>
                  </>
                )}
              </span>
              <EntregaDelInsumo linea={l} estadoRq={rq.estado} />
              {/* Entre 768 y 1279 px parte en dos renglones, como la de «En qué va»: «Se pasa del
                  metrado» en uno solo pedía 153 px de columna y la tabla no cabía a 1024. */}
              {frenados.includes(l) && rq.estado !== 'ANULADO' && rq.estado !== 'ENTREGADO' && (
                <Insignia tono={ESTADO_METRADO[metrado.get(l.id)!.estado].tono} className="mt-0.5 md:max-xl:whitespace-normal" data-metrado={metrado.get(l.id)!.estado}>
                  {ESTADO_METRADO[metrado.get(l.id)!.estado].etiqueta}
                </Insignia>
              )}
            </li>
          ))}
        </ul>
      </TD>
      <TD className="align-top" data-rotulo="En qué va">
        <span className="inline-flex flex-wrap items-center gap-1">
          {enEspera ? (
            <Insignia tono={enEspera.tono} data-freno={freno?.freno}>
              {enEspera.etiqueta}
            </Insignia>
          ) : estado ? (
            <Insignia tono={estado.tono}>{estado.etiqueta}</Insignia>
          ) : (
            rq.estado
          )}
          {/* Aquí no todo lo tiene quien mira (la OC espera a Gerencia, el conductor salió): se ve de quién son los días. */}
          {/* Entre 768 y 1279 px el nombre largo del puesto parte en dos renglones: «Supervisor de
              maestranza · desde hoy» en uno solo pedía 267 px de columna y la tabla se salía
              73 px de su tarjeta a 1024. */}
          {/* Siguió sin esperar y el área todavía no da su paso (entrega 4): la excepción, en ámbar. */}
          {sinValidar?.siguio && rq.estado !== 'PEDIDO' && (
            <Insignia tono="aviso" title="Almacén lo revisó sin esperar la validación de Requerimientos" data-sin-validar>
              Sin validar
            </Insignia>
          )}
          {sinRevision?.siguio && (
            <Insignia tono="aviso" title="Se compró sin esperar la revisión de stock de Almacén" data-sin-revision>
              Sin revisión de stock
            </Insignia>
          )}
          <DiasEnEspera
            dias={espera?.dias}
            desde={espera?.en}
            quien={espera?.puesto}
            verQuien
            className="md:max-xl:whitespace-normal"
          />
        </span>
        {/* Con todo prestado, la barra diría «Listo en almacén» debajo de «Espera reposición». */}
        {!prestado && <AvanceDelRequerimiento rq={rq} frenado={enEspera && { etiqueta: enEspera.etapa, tono: enEspera.tono }} />}
        <ul className="mt-1 space-y-0.5 text-xs text-texto-suave">
          {pasos.map((p) =>
            typeof p === 'string' ? (
              <li key={p}>{p}</li>
            ) : (
              <li key={p.etiqueta} className={p.faltante ? 'text-texto' : undefined} data-faltante={p.faltante || undefined}>
                <span className={`font-medium ${p.clase}`}>{p.etiqueta}</span> {p.texto}
              </li>
            ),
          )}
        </ul>
        {/* Plegado; quién lo tiene y hace cuánto ya lo dice la insignia de arriba. */}
        <Recorrido pasos={recorrido} className="mt-2 max-w-sm rounded-[var(--radius-base)] border border-borde" relleno="px-2" sinQuienEnElResumen />
      </TD>
      {/* Los botones en un renglón y lo que se espera a todo el ancho; sin
          acciones, la celda no deja un hueco en la ficha (`globals.css`). */}
      {/* Sin aire a la izquierda hasta 1280 px: la celda de al lado ya deja
          12 px, y a 1024 la tabla se salía 10 px de su tarjeta. */}
      <TD className="align-top md:pl-0 xl:pl-3">
        <AccionesDeFila>
          {recibe && freno && (
            <p className="max-w-xs basis-full text-xs text-texto-suave md:text-right" data-espera-metrado>
              <span className={`font-medium ${freno.freno === 'VISTO' ? 'text-aviso' : 'text-peligro'}`}>
                {freno.freno === 'VISTO' ? 'Espera el visto de Requerimientos.' : 'Espera el sustento de quien pidió.'}
              </span>{' '}
              {freno.items.length === 1 ? `El insumo ${freno.items[0]} se pasa` : `Los insumos ${listaDeItems(freno.items)} se pasan`} del
              metrado de Diseño
              {freno.sinSustento.length === 0
                ? ` y ya ${freno.items.length === 1 ? 'tiene' : 'tienen'} su sustento. Te llega el aviso cuando ${freno.items.length === 1 ? 'lo' : 'los'} autorice`
                : `. ${queFaltaDelFreno(freno)}. Cuando Requerimientos ${freno.items.length === 1 ? 'lo' : 'los'} autorice te llega el aviso`}
              ; si deja de pasarse, queda para revisar aquí.
            </p>
          )}
          {recibe && rq.estado === 'PEDIDO' && !seRevisa && (
            <p className="max-w-xs basis-full text-xs text-texto-suave md:text-right" data-espera-validacion>
              <span className="font-medium text-texto">Espera la validación de Requerimientos.</span>{' '}
              {frenados.length > 0
                ? `${frenados.length === 1 ? 'Un insumo se pasa' : 'Algunos insumos se pasan'} del metrado de Diseño: Requerimientos lo revisa al validarlo, y no se adelanta sin ella.`
                : !rq.area_id || (sinValidar && sinValidar.modo !== 'FRENA' && !sinValidar.sigueEl)
                  ? 'El pedido llegó con el área de quien lo pidió y no con la que lo necesita: Requerimientos la elige al validarlo.'
                  : sinValidar?.sigueEl && sinValidar.modo !== 'FRENA'
                    ? `Si no la da, desde el ${fecha(sinValidar.sigueEl)} puedes revisarlo sin esperar.`
                    : 'Cuando la dé, queda aquí para revisar.'}
            </p>
          )}
          {seRevisa && rq.estado === 'PEDIDO' && (
            <p className="order-last max-w-xs basis-full text-xs text-texto-suave md:text-right" data-revisar-sin-validacion>
              <span className="font-medium text-aviso">
                Requerimientos no lo validó en {sinValidar?.diasDeEspera === 1 ? 'un día hábil' : `${sinValidar?.diasDeEspera ?? 2} días hábiles`}.
              </span>{' '}
              Puedes revisarlo con un motivo corto; Requerimientos recibe el aviso para validarlo después.
            </p>
          )}
          {rq.estado === 'EN_ATENCION' && seRevisa && frenados.length > 0 && (
            <p className="max-w-xs basis-full text-xs text-texto-suave md:text-right" data-espera-metrado>
              <span className="font-medium text-aviso">Espera el visto de Requerimientos.</span> Se compró sin tu revisión y{' '}
              {frenados.length === 1 ? 'un insumo se pasa' : 'algunos insumos se pasan'} del metrado de Diseño: lo revisas cuando
              Requerimientos lo autorice.
            </p>
          )}
          {seRevisa && !freno && !(rq.estado === 'EN_ATENCION' && frenados.length > 0) && (
            <RevisarStock
              sinValidar={rq.estado === 'PEDIDO'}
              tarde={rq.estado === 'EN_ATENCION'}
              id={rq.id}
              numero={rq.numero}
              codigo={rq.codigo_interno}
              compra={quienCompra}
              insumos={rq.lineas.map((l) => ({
                item: l.item,
                descripcion: l.descripcion,
                cantidad: l.cantidad,
                unidad: l.unidad,
                nuevo: l.material_nuevo && !l.material_id,
                codigo: l.material_codigo,
                unidad_pendiente: l.material_unidad_pendiente,
                sistema: sistemaDelInsumo(l, stock),
              }))}
              materiales={rq.lineas.some((l) => l.material_nuevo && !l.material_id) ? catalogo : []}
              stockDelCatalogo={rq.lineas.some((l) => l.material_nuevo && !l.material_id) ? stockDelCatalogo : {}}
            />
          )}
          {generaOc && (
            <EnlaceBoton href={`/requerimientos/atencion?vista=comprar&rq=${rq.id}`} tamano="sm">
              <ShoppingCart aria-hidden className="size-4" />
              Generar OC
            </EnlaceBoton>
          )}
          {compra && rq.estado === 'POR_ATENDER' && !freno && sinRevision && sinRevision.modo !== 'FRENA' && (
            <p className="order-last max-w-xs basis-full text-xs text-texto-suave md:text-right" data-espera-revision>
              {compraSinRevision ? (
                <>
                  <span className="font-medium text-aviso">
                    Almacén no revisó el stock en {sinRevision.diasDeEspera === 1 ? 'un día hábil' : `${sinRevision.diasDeEspera ?? 2} días hábiles`}.
                  </span>{' '}
                  Puedes comprarlo sin
                  esperar: la orden pide un motivo corto y llega a Gerencia marcada «sin revisión de stock».
                </>
              ) : (
                <>
                  <span className="font-medium text-texto">Espera la revisión de stock de Almacén.</span>
                  {sinRevision.sigueEl && ` Si no la hace, desde el ${fecha(sinRevision.sigueEl)} puedes comprarlo sin esperar.`}
                </>
              )}
            </p>
          )}
          {/* Un solo primario: con «Generar OC» al lado, «Lo estoy comprando» va con borde. */}
          {compra && rq.estado === 'SIN_STOCK' && (
            <PasoRequerimiento id={rq.id} numero={rq.numero} paso="en_atencion" variante={generaOc ? 'contorno' : undefined} />
          )}
          {prestado && (recibe || despacha) && (
            <p className="max-w-xs basis-full text-xs text-texto-suave md:text-right" data-espera-reposicion>
              <span className="font-medium text-aviso">Prestado a otro código: espera su reposición.</span> No hay nada que recoger.
              <Link
                href={enlaceAlPrestamo(rq.codigo_interno)}
                className="flex min-h-6 w-fit items-center font-medium text-acento hover:underline md:ml-auto pointer-coarse:min-h-11"
              >
                Ver el préstamo
              </Link>
            </p>
          )}
          {/* Con todo prestado, solo si ya recogieron una parte: para cerrarlo con faltante si lo demás ya no hace falta.
              Con la revisión tardía al lado, o con algo sin llegar, «Listo» va con borde. */}
          {recibe && (!prestado || partes.some((p) => p !== null && p.entregado > 0)) && (rq.estado === 'SIN_STOCK' || rq.estado === 'EN_ATENCION') && (
            <PasoRequerimiento
              id={rq.id}
              numero={rq.numero}
              paso="listo"
              variante={revisionTardia || !yaEstaTodo ? 'contorno' : undefined}
              prestado={prestado}
              sinLlegar={sinLlegar}
            />
          )}
          {despacha && rq.estado === 'LISTO_EN_ALMACEN' && (porSacar?.length === 0 ? (
            <PasoRequerimiento id={rq.id} numero={rq.numero} paso="entregado" />
          ) : (
            <>
              {/* Si no se pudo leer lo que falta, «Entregado» va al lado y el
                  primario es él: dos primarios juntos no dicen cuál va primero. */}
              {/* Entre 768 y 1279 px el botón dice «Registrar la salida»: entero medía 229 px y dejaba
                  los insumos en 130. El nombre para el lector sigue entero. */}
              {!prestado && <EnlaceBoton
                href={`/almacen/kardex?rq=${rq.id}`}
                tamano="sm"
                variante={porSacar === null ? 'secundario' : 'primario'}
                aria-label="Registrar la salida en el kardex"
              >
                <ArrowUpFromLine aria-hidden className="size-4" />
                <span>
                  Registrar la salida<span className="md:max-xl:hidden"> en el kardex</span>
                </span>
              </EnlaceBoton>}
              {porSacar === null && <PasoRequerimiento id={rq.id} numero={rq.numero} paso="entregado" />}
              {/* Para lo que ya no va a salir: sin esto el RQ quedaba listo para
                  siempre. También cuando no se pudo leer lo que falta, porque la
                  base igual rechaza «Entregado» y pide entregarlo con faltante. */}
              <EntregarConFaltante id={rq.id} numero={rq.numero} faltan={porSacar} />
              {/* Debajo de los dos botones: entre ellos los partía en dos renglones. */}
              {porSacarHoy !== null && !prestado && (
                <p className="basis-full text-xs text-texto-suave md:text-right" data-por-sacar={porSacarHoy.length}>
                  {porSacarHoy.length === 1 ? 'Falta la salida de 1 insumo' : `Falta la salida de ${porSacarHoy.length} insumos`}; después se
                  marca entregado. Si ya no va a salir, se entrega con faltante.
                </p>
              )}
            </>
          ))}
        </AccionesDeFila>
      </TD>
    </TR>
  )
}
