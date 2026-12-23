import { FileText, Truck } from 'lucide-react'
import { notFound } from 'next/navigation'

import { AvisoSinCronograma, AvisoSinEntreAreas } from '@/components/codigo-interno/cronograma'
import { ListaEtapas, resumenEtapas } from '@/components/codigo-interno/etapas'
import { TablaComparada, TablaListaDiseno, TablaLoPedido } from '@/components/codigo-interno/materiales'
import { ListaDxf } from '@/components/codigo-interno/dxf'
import { ImagenDelCodigo } from '@/components/codigo-interno/imagen-del-codigo'
import { TarjetaLoQueDebeDiseno } from '@/components/codigo-interno/lo-que-debe-diseno'
import { ListaPlanos } from '@/components/codigo-interno/planos'
import { FranjaCambioDeAccesorios } from '@/components/documentos/franja-cambio-de-accesorios'
import { FranjaCambioDeCliente } from '@/components/documentos/franja-cambio-de-cliente'
import { DelDocumento } from '@/components/estructura/del-documento'
import { EncabezadoPagina } from '@/components/estructura/encabezado-pagina'
import { IrALaTarjetaDelAviso } from '@/components/estructura/ir-a-la-tarjeta-del-aviso'
import { PastillaFiltro } from '@/components/estructura/pastilla-filtro'
import { Insignia } from '@/components/ui/etiqueta-estado'
import { Indicador } from '@/components/ui/indicador'
import { Tarjeta, TarjetaCabecera, TarjetaCuerpo } from '@/components/ui/tarjeta'
import { SinDatos } from '@/components/ui/tabla'
import {
  areasDePlanos,
  areasParaEtapas,
  datosDelCronograma,
  codigosDeDiseno,
  dxfDeCodigo,
  etapasDeCodigo,
  historialDePlano,
  listaDeMateriales,
  loPedidoDelCodigo,
  materialesComparados,
  materialesParaElegir,
  ordenesDelCodigo,
  planosDeCodigo,
  type FichaDeOrden,
  type OrdenDelCodigo,
} from '@/lib/datos/diseno-codigos'
import { quienSubioYQuienLeyo, type LecturasDelCodigo } from '@/lib/datos/quien-subio-y-quien-leyo'
import { QUE_DICE_EL_AVISO } from '@/components/codigo-interno/quien-subio-y-quien-leyo'
import { ultimoCambioDeCliente } from '@/lib/datos/cambios-de-cliente'
import { limitePorVencer } from '@/lib/datos/limite-por-vencer'
import { imagenDelCodigo } from '@/lib/datos/imagenes-de-codigo'
import { loQueDebeDiseno } from '@/lib/datos/lo-que-debe-diseno'
import { etapasEntreAreas, responsablesDeEtapas } from '@/lib/datos/tiempos-entrega'
import { esUnidadDeDiseno, normalizarCodigo } from '@/lib/dominio/codigos-internos'
import { VISTAS_DISENO, vistaDisenoValida, type VistaDiseno } from '@/lib/dominio/diseno-codigos'
import { loQueFaltaDeLaFicha, ORDEN_DE_PARTES, PARTES_DE_FICHA } from '@/lib/dominio/ficha-tecnica'
import { ESTADO_OT, definir } from '@/lib/dominio/estados'
import { cantidad, fecha, fechaHora, hoyLima } from '@/lib/format'
import { exigirPermiso, puede } from '@/lib/sesion'

import {
  AnularPlano,
  CambiarPeso,
  CargarDxf,
  CargarPlano,
  CorregirMaterial,
  FormularioMaterial,
  QuitarDxf,
  QuitarEnvioDxf,
  QuitarFicha,
  QuitarMaterial,
  GrupoDeFicha,
  SubirFicha,
  SubirRevision,
} from './formularios'

export const metadata = { title: 'Código interno · Diseño' }

/**
 * Un código interno visto por Diseño: su OT arriba —la que Administración cargó
 * con el código, sobre la cotización aprobada (migración 20261027200000)— y
 * debajo sus planos, su
 * lista de materiales y sus etapas, cada uno en su pestaña. Lo que antes Diseño
 * cargaba en la OT, ahora va aquí, por el código de la unidad (migración
 * 20261015200000).
 */
export default async function PaginaCodigoDeDiseno({ searchParams }: PageProps<'/diseno/codigo'>) {
  // El colaborador de Diseño entra solo por la lista de materiales (`diseno.materiales`,
  // observaciones de Diseño del 2026-12-02): los planos, los DXF y las etapas son de
  // quien tiene `diseno.codigos`.
  const perfil = await exigirPermiso(['diseno.codigos', 'diseno.materiales'])
  const completo = puede(perfil, 'diseno.codigos')
  const params = await searchParams
  const codigo = typeof params.codigo === 'string' ? normalizarCodigo(params.codigo) : ''
  if (codigo.length < 2 || codigo.length > 60) notFound()
  const vista = completo ? vistaDisenoValida(params.vista) : 'materiales'
  const titulo = VISTAS_DISENO.find((v) => v.valor === vista)?.titulo ?? 'Planos'

  const [codigos, ordenes, debe, cambioDeCliente, imagen] = await Promise.all([
    codigosDeDiseno(),
    // La OT y lo que Diseño entrega son de quien tiene `diseno.codigos`: el colaborador no lee
    // la unidad ni el cliente, y la pantalla le diría «sin OT» de una unidad que sí la tiene.
    codigo === 'PLANTA' || !completo ? Promise.resolve([]) : ordenesDelCodigo(codigo),
    // Si no se puede leer, la tarjeta lo dice: el resto del código sigue a la vista.
    // La oficina y «todos los activos» no son unidad: no se les pide nada.
    !completo || !esUnidadDeDiseno(codigo)
      ? Promise.resolve('no-es-unidad' as const)
      : loQueDebeDiseno([codigo]).catch((e: unknown) => {
          console.error('[diseno/codigo] lo que debe Diseño:', e)
          return null
        }),
    // Si la unidad cambió de cliente, Diseño lo lee y marca su «Enterado» aquí también.
    esUnidadDeDiseno(codigo) ? ultimoCambioDeCliente({ codigo }) : Promise.resolve(null),
    // Su diseño, que pone el Tramitador.
    esUnidadDeDiseno(codigo) ? imagenDelCodigo(codigo) : Promise.resolve(null),
  ])
  const resumen = codigos.find((c) => c.codigo === codigo)

  return (
    <>
      <EncabezadoPagina
        titulo={<span className="font-mono break-all">{codigo}</span>}
        descripcion={resumen?.unidad ?? (resumen ? undefined : 'Código nuevo: todavía no aparece en ningún documento. Aparece en las listas apenas cargues algo.')}
        migas={[{ titulo, ruta: `/diseno/${vista}` }, { titulo: codigo }]}
        imagen={imagen && <ImagenDelCodigo codigo={codigo} unidad={resumen?.unidad} imagen={imagen} />}
      />
      <IrALaTarjetaDelAviso />
      <FranjaCambioDeCliente cambio={cambioDeCliente} />
      {esUnidadDeDiseno(codigo) && <FranjaCambioDeAccesorios codigo={codigo} />}

      {codigo === 'PLANTA' ? (
        <Tarjeta>
          <TarjetaCuerpo>
            <p className="text-sm text-texto">PLANTA no es una unidad: los planos, los materiales y las etapas van con el código interno de cada unidad.</p>
          </TarjetaCuerpo>
        </Tarjeta>
      ) : (
        // El código lo elige la búsqueda: con otro, todo se monta de nuevo (X1).
        <DelDocumento documento={`codigo:${codigo}`}>
          <div className="space-y-5">
            {completo && <OrdenesDelCodigo ordenes={ordenes} yo={perfil.id} puedeAdjuntar />}

            <div className={completo ? 'grid grid-cols-3 gap-3' : 'grid grid-cols-1 gap-3'}>
              {completo && (
                <Indicador
                  titulo="Planos"
                  valor={String(resumen?.planos ?? 0)}
                  tono={(resumen?.planos_por_recibir ?? 0) > 0 ? 'aviso' : 'neutro'}
                  pie={(resumen?.planos_por_recibir ?? 0) > 0 ? `${resumen?.planos_por_recibir} por recibir` : 'Vigentes'}
                />
              )}
              <Indicador titulo="Materiales" valor={String(resumen?.materiales ?? 0)} pie="Líneas en la lista" />
              {completo && (
                <Indicador
                  titulo="Etapas"
                  valor={`${resumen?.etapas_terminadas ?? 0} de ${resumen?.etapas ?? 0}`}
                  tono={(resumen?.etapas_vencidas ?? 0) > 0 ? 'peligro' : 'neutro'}
                  pie={(resumen?.etapas_vencidas ?? 0) > 0 ? `${resumen?.etapas_vencidas} ${resumen?.etapas_vencidas === 1 ? 'vencida' : 'vencidas'}` : 'Terminadas'}
                />
              )}
            </div>

            {debe !== 'no-es-unidad' && <TarjetaLoQueDebeDiseno d={debe === null ? null : debe.get(codigo)} />}

            {completo && (
              <PastillaFiltro
                ruta="/diseno/codigo"
                clave="vista"
                params={params}
                activo={vista === 'planos' ? null : vista}
                etiqueta="Secciones del código"
                opciones={VISTAS_DISENO.map((v) => ({ valor: v.valor === 'planos' ? null : v.valor, etiqueta: v.etiqueta }))}
              />
            )}

            <Vista vista={vista} codigo={codigo} completo={completo} />
          </div>
        </DelDocumento>
      )}
    </>
  )
}

/**
 * La ficha técnica de una OT, parte por parte: qué hay de las medidas generales
 * y de las vistas, y qué falta. No se da por entregada con un archivo cualquiera.
 */
function FichaTecnicaDeLaOt({
  numero,
  fichas,
  yo,
  ordenId,
  completaEn,
}: {
  numero: string
  fichas: FichaDeOrden[]
  yo: string
  ordenId: string
  /** Otra OT de este código que ya tiene la ficha completa: la ficha es de la unidad, y basta una. */
  completaEn: string | null
}) {
  const faltan = loQueFaltaDeLaFicha(fichas.map((f) => f.parte))
  return (
    <GrupoDeFicha ordenId={ordenId} etiqueta={`Ficha técnica de la OT ${numero}`} archivos={fichas.length}>
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
        <span className="font-medium text-texto">Ficha técnica</span>
        {!faltan ? (
          <Insignia tono="exito">Medidas y vistas adjuntas</Insignia>
        ) : completaEn ? (
          <Insignia tono="neutro">La ficha de la unidad está en la OT {completaEn}</Insignia>
        ) : (
          <Insignia tono="aviso">Faltan {faltan}</Insignia>
        )}
      </p>
      {/* Parte por parte: qué archivos tiene cada una. Lo que falta ya lo dice la insignia. */}
      <dl className="space-y-1.5">
        {ORDEN_DE_PARTES.map((parte) => {
          const suyas = fichas.filter((f) => f.parte === parte)
          return (
            <div key={parte} className="sm:grid sm:grid-cols-[9.5rem_minmax(0,1fr)] sm:gap-x-3" data-parte-de-ficha={parte}>
              <dt className="text-xs font-medium text-texto-suave sm:pt-2.5">{PARTES_DE_FICHA[parte].etiqueta}</dt>
              <dd className="min-w-0">
                {suyas.length === 0 ? (
                  <span className="inline-flex items-center text-sm text-texto-tenue sm:min-h-9">
                    {completaEn ? 'Sin archivos en esta OT' : `Sin archivos todavía. ${PARTES_DE_FICHA[parte].lleva}`}
                  </span>
                ) : (
                  <ul className="space-y-1 sm:max-w-2xl sm:space-y-0.5">
                    {suyas.map((f) => (
                      <li key={f.id} className="flex items-center gap-2 text-sm" data-ficha={f.nombre} data-parte={f.parte}>
                        <Truck aria-hidden className="size-4 shrink-0 text-texto-suave" />
                        {/* El nombre y su fecha ocupan el renglón y el tacho va al final: en el teléfono no queda solo, y en el monitor hacen columna. */}
                        {f.url ? (
                          <a
                            href={f.url}
                            target="_blank"
                            rel="noreferrer"
                            data-visor-nombre={f.nombre}
                            className="group flex min-h-11 min-w-0 flex-1 flex-col justify-center sm:min-h-0 sm:flex-row sm:flex-wrap sm:items-center sm:justify-start sm:gap-x-2 sm:pointer-coarse:min-h-11"
                          >
                            <span className="break-all text-acento group-hover:underline">{f.nombre}</span>
                            <span className="text-xs text-texto-suave">{fechaHora(f.subido_en)}</span>
                          </a>
                        ) : (
                          <span className="flex min-w-0 flex-1 flex-col sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-2">
                            <span className="break-all text-texto">{f.nombre}</span>
                            <span className="text-xs text-texto-suave">{fechaHora(f.subido_en)}</span>
                          </span>
                        )}
                        {f.subido_por === yo && (
                          <QuitarFicha id={f.id} ordenId={ordenId} nombre={f.nombre} parte={f.parte} unico={suyas.length === 1} />
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </dd>
            </div>
          )
        })}
      </dl>
    </GrupoDeFicha>
  )
}

/**
 * La OT del código: con qué se trabaja y para cuándo. Un código puede tener más
 * de una (otro trabajo para la misma unidad): van todas, la más nueva primero.
 * Junto a cada una, la ficha técnica de la unidad que Diseño adjunta: las
 * medidas generales y las vistas, para los logos y los trámites.
 */
function OrdenesDelCodigo({ ordenes, yo, puedeAdjuntar }: { ordenes: OrdenDelCodigo[]; yo: string; puedeAdjuntar: boolean }) {
  if (ordenes.length === 0) {
    return (
      <p className="rounded-[var(--radius-base)] bg-superficie-2 px-3 py-2 text-sm text-texto-suave">
        Este código todavía no tiene OT: llega cuando Administración la carga, sobre la cotización que aprobó Gerencia. Ahí también Diseño le adjunta la
        ficha técnica: las medidas generales y las vistas de la unidad.
      </p>
    )
  }
  // La ficha es de la unidad: si una OT del código la tiene completa, las demás dicen dónde está.
  const completa = ordenes.find((o) => loQueFaltaDeLaFicha(o.fichas.map((f) => f.parte)) === null)
  return (
    <Tarjeta>
      <TarjetaCabecera
        titulo={ordenes.length === 1 ? 'Orden de trabajo' : 'Órdenes de trabajo'}
        ayuda="La que Administración cargó al darle su código interno. Es la guía para los planos, los materiales y las etapas. Junto a ella va la ficha técnica de la unidad, que adjunta Diseño: las medidas generales (largo, ancho y alto) y las vistas (frontal, lateral, posterior y superior), para hacer los logos y los trámites."
      />
      <TarjetaCuerpo>
        <ul className="divide-y divide-borde">
          {ordenes.map((o) => (
            <li key={o.id} className="space-y-2 py-2.5 first:pt-0 last:pb-0">
              <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
                <div className="min-w-0 space-y-0.5">
                  <p className="flex flex-wrap items-center gap-2">
                    <span className="text-base font-semibold tabular text-texto">OT {o.numero}</span>
                    <Insignia tono={definir(ESTADO_OT, o.estado).tono}>{definir(ESTADO_OT, o.estado).etiqueta}</Insignia>
                  </p>
                  <p className="text-sm text-texto-suave">
                    {[o.descripcion, o.cliente].filter(Boolean).join(' · ')}
                    {o.fecha_entrega ? ` · entrega prometida ${fecha(o.fecha_entrega)}` : ''}
                  </p>
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1">
                  {o.url ? (
                    <a href={o.url} target="_blank" rel="noreferrer" data-visor-nombre={`OT ${o.numero}`} className="inline-flex min-h-11 items-center gap-1.5 text-sm text-acento hover:underline sm:min-h-0">
                      <FileText aria-hidden className="size-4 shrink-0" />
                      Abrir el PDF de la OT
                    </a>
                  ) : (
                    <span className="text-xs text-texto-tenue">{o.pdf_nombre ? 'No se pudo abrir el PDF: recarga la página.' : 'Sin PDF'}</span>
                  )}
                  {puedeAdjuntar && (
                    <SubirFicha
                      ordenId={o.id}
                      numero={o.numero}
                      faltan={loQueFaltaDeLaFicha(o.fichas.map((f) => f.parte))}
                      completaEn={completa && completa.id !== o.id ? completa.numero : null}
                    />
                  )}
                </div>
              </div>
              <FichaTecnicaDeLaOt
                numero={o.numero}
                fichas={o.fichas}
                yo={yo}
                ordenId={o.id}
                completaEn={completa && completa.id !== o.id ? completa.numero : null}
              />
            </li>
          ))}
        </ul>
      </TarjetaCuerpo>
    </Tarjeta>
  )
}

/** Cada pestaña carga solo lo suyo. */
async function Vista({ vista, codigo, completo }: { vista: VistaDiseno; codigo: string; completo: boolean }) {
  if (vista === 'materiales') return <VistaMateriales codigo={codigo} completo={completo} />
  if (vista === 'etapas') return <VistaEtapas codigo={codigo} />
  if (vista === 'dxf') return <VistaDxf codigo={codigo} />
  return <VistaPlanos codigo={codigo} />
}

/**
 * Quién subió cada versión y si el taller leyó su aviso. Si no se puede leer,
 * la lista sale igual, sin eso, y una línea lo dice.
 */
function lecturasDe(codigo: string): Promise<LecturasDelCodigo | null> {
  return quienSubioYQuienLeyo(codigo).catch((e: unknown) => {
    console.error('[diseno/codigo] quién subió y quién leyó:', e)
    return null
  })
}

function NoSeLeyoQuienLeyo() {
  return (
    <p role="status" className="text-xs text-texto-suave">
      No se pudo leer quién subió cada versión ni si el taller leyó su aviso. Vuelve a cargar la pantalla en un momento.
    </p>
  )
}


async function VistaPlanos({ codigo }: { codigo: string }) {
  const [planos, areas, etapas, lecturas] = await Promise.all([
    planosDeCodigo(codigo),
    areasDePlanos(),
    etapasDeCodigo(codigo),
    lecturasDe(codigo),
  ])
  const conHistoria = planos.filter((p) => p.revisiones > 1)
  const repartido = planos.filter((p) => !p.anulado_en).reduce((suma, p) => suma + (p.peso ?? 0), 0)
  const libre = Math.max(0, Math.round((100 - repartido) * 100) / 100)
  const sinPeso = planos.filter((p) => !p.anulado_en && p.peso === null).length
  const historial = new Map(await Promise.all(conHistoria.map(async (p) => [p.id, await historialDePlano(p.id)] as const)))
  return (
    <>
      <Tarjeta>
        <TarjetaCabecera
          titulo="Cargar un plano"
          ayuda="Cada plano va a un área de producción. Si el mismo número va a dos áreas, cárgalo una vez para cada una. Para corregir uno ya cargado, súbele una revisión."
        />
        <TarjetaCuerpo>
          <CargarPlano codigo={codigo} areas={areas} repartido={repartido} solicitud={{ plano: crypto.randomUUID(), revision: crypto.randomUUID() }} />
        </TarjetaCuerpo>
      </Tarjeta>

      <Tarjeta>
        <TarjetaCabecera
          titulo="Planos del código"
          descripcion={
            planos.length === 0
              ? undefined
              : `Repartido entre los planos: ${cantidad(repartido)} % de la unidad${libre > 0 ? ` · el ${cantidad(libre)} % restante se mide por ${etapas.length > 0 ? 'las etapas' : 'las actividades del reporte diario'}` : ''}${
                  sinPeso > 0 ? ` · ${sinPeso} sin porcentaje` : ''
                }`
          }
          ayuda={`La revisión vigente de cada plano, quién de Diseño la subió, si el área leyó su aviso y si el supervisor ya la recibió, y el porcentaje de la unidad que representa. El avance de la unidad suma lo que avanzó cada plano por su porcentaje; lo que no se repartió en planos se mide por las etapas.${QUE_DICE_EL_AVISO}`}
        />
        <TarjetaCuerpo className="space-y-3">
          {lecturas === null && planos.length > 0 && <NoSeLeyoQuienLeyo />}
          {planos.length === 0 ? (
            <SinDatos compacto titulo="Todavía no hay planos" descripcion="Carga el primero con el formulario de arriba." />
          ) : (
            <ListaPlanos
              planos={planos}
              avisarSinPeso
              historial={historial}
              lecturas={lecturas?.planos}
              acciones={(p) =>
                p.anulado_en ? null : (
                  <>
                    <CambiarPeso plano={p.id} numero={p.numero} peso={p.peso} libre={libre} />
                    <SubirRevision plano={p.id} numero={p.numero} solicitudId={crypto.randomUUID()} />
                    <AnularPlano plano={p.id} numero={p.numero} />
                  </>
                )
              }
            />
          )}
        </TarjetaCuerpo>
      </Tarjeta>
    </>
  )
}

async function VistaMateriales({ codigo, completo }: { codigo: string; completo: boolean }) {
  const [lineas, comparados, pedido, catalogo, planos] = await Promise.all([
    listaDeMateriales(codigo),
    materialesComparados(codigo),
    loPedidoDelCodigo(codigo),
    materialesParaElegir(),
    // Sin el peso: es de la tabla de planos, que el colaborador no lee; la función da el número y el nombre.
    planosDeCodigo(codigo, { conPeso: false }),
  ])
  const opciones = catalogo.map((m) => ({ valor: m.id, etiqueta: m.descripcion, detalle: [m.codigo, m.unidad].filter(Boolean).join(' · ') }))
  const planosVigentes = planos.filter((p) => !p.anulado_en).map((p) => ({ id: p.id, etiqueta: `${p.numero} · ${p.nombre} (${p.area})` }))
  return (
    <>
      <Tarjeta>
        <TarjetaCabecera
          titulo="Agregar a la lista"
          ayuda={`El material del catálogo, cuánto lleva la unidad y, si sale de uno, el plano. Si un material no está en el catálogo, ${completo ? 'dalo de alta en Materiales' : 'pídele al supervisor de Diseño que lo dé de alta'}.`}
        />
        <TarjetaCuerpo>
          <FormularioMaterial
            codigo={codigo}
            materiales={opciones}
            planos={planosVigentes}
            sinCoincidencias={completo ? 'Dalo de alta en Materiales.' : 'Pídele al supervisor de Diseño que lo dé de alta.'}
          />
        </TarjetaCuerpo>
      </Tarjeta>

      <Tarjeta className="overflow-hidden">
        <TarjetaCabecera titulo="Lista de materiales" ayuda="Lo que lleva la unidad según Diseño. Es referencia: no genera requerimientos." />
        <TablaListaDiseno
          lineas={lineas}
          acciones={(l) => (
            <span className="inline-flex">
              <CorregirMaterial codigo={codigo} materiales={opciones} planos={planosVigentes} linea={l} nombre={l.material} />
              <QuitarMaterial id={l.id} nombre={l.material} />
            </span>
          )}
        />
      </Tarjeta>

      <Tarjeta className="overflow-hidden">
        <TarjetaCabecera
          titulo="La lista contra lo comprado y lo salido"
          ayuda="Lo comprado son las OC para este código, también las que esperan a Gerencia, menos las rechazadas y las anuladas. De una OC que junta varios códigos va solo la parte de este, en proporción a lo que le faltaba: puede salir con decimales. Lo salido, las salidas del almacén para el código menos lo devuelto. «Con reemplazo»: Logística compró otra marca u otra medida, y debajo dice cuánto. «Reemplazo»: el que va en su lugar. Si ese también está en la lista de Diseño, «Solo reemplazo» es que lo suyo todavía no se compra, y «También reemplaza», que una parte va por el otro."
        />
        <TablaComparada materiales={comparados} />
      </Tarjeta>

      <Tarjeta className="overflow-hidden">
        <TarjetaCabecera titulo="Lo que pidieron las áreas" ayuda="Los requerimientos con este código, menos los anulados, con el insumo como lo escribió cada área." />
        <TablaLoPedido lineas={pedido} />
      </Tarjeta>
    </>
  )
}

async function VistaEtapas({ codigo }: { codigo: string }) {
  // El cronograma, encadenado a las etapas: no espera a las demás consultas.
  const leerEtapas = etapasDeCodigo(codigo)
  const [etapas, cronograma, planos, limite, responsables, entreAreas] = await Promise.all([
    leerEtapas,
    leerEtapas.then(datosDelCronograma, () => null),
    planosDeCodigo(codigo),
    limitePorVencer(),
    responsablesDeEtapas(codigo),
    // Lo que espera a Recursos Humanos (la etapa por confirmar, el plazo). Pide
    // la misma puerta que las etapas: si falla igual, se anota y la lista sale
    // sin eso, y el cronograma dice «fuera del plazo de su etapa».
    etapasEntreAreas(codigo).catch((e: unknown) => {
      console.error('Diseño: no se pudo leer qué etapas esperan a Recursos Humanos.', e)
      return null
    }),
  ])
  // Desde la migración 20261201300000 las etapas las arma Recursos Humanos y
  // las marca el supervisor de cada área: Diseño solo las consulta, también el
  // cronograma de cada área con los planos que tomó (migración 20261204200000).
  const hoy = hoyLima()
  return (
    <Tarjeta>
      <TarjetaCabecera
        titulo="Etapas de la unidad"
        descripcion={etapas.length > 0 ? `${resumenEtapas(etapas, hoy)}.` : undefined}
        ayuda="Las reparte Recursos Humanos, una por área, con su fecha comprometida, y las puede mover. Debajo de cada etapa va el cronograma de actividades que armó su área, con los planos de Diseño que toca cada una; su supervisor marca cuándo empezó y terminó, y el avance sale de su reporte diario. Una etapa cuenta como vencida, una sola vez, si ella o una de sus actividades pasó su fecha. Diseño las consulta."
      />
      <TarjetaCuerpo>
        {etapas.length === 0 ? (
          <SinDatos
            compacto
            titulo="Este código todavía no tiene etapas"
            descripcion="Las reparte Recursos Humanos en Tiempos de entrega, una por área, con su fecha comprometida."
          />
        ) : (
          <>
            {cronograma === null && <AvisoSinCronograma />}
            {entreAreas === null && <AvisoSinEntreAreas />}
            <ListaEtapas
              etapas={etapas}
              hoy={hoy}
              limite={limite}
              responsables={responsables}
              conPlanosConPeso={planos.some((p) => !p.anulado_en && (p.peso ?? 0) > 0)}
              cronograma={cronograma ? { dias: cronograma.dias } : undefined}
              planosDe={cronograma?.planosDe}
              entreAreas={entreAreas ?? undefined}
            />
          </>
        )}
      </TarjetaCuerpo>
    </Tarjeta>
  )
}

/** Los DXF del código para el corte: Diseño los sube; Maestranza los descarga. */
async function VistaDxf({ codigo }: { codigo: string }) {
  const [archivos, lecturas] = await Promise.all([dxfDeCodigo(codigo), lecturasDe(codigo)])
  return (
    <>
      <Tarjeta>
        <TarjetaCabecera
          titulo="Cargar DXF"
          ayuda="Los .dxf para el corte en plasma, varios a la vez, o comprimidos. Solo los ven Diseño y Maestranza; a su supervisor le llega un aviso por envío."
        />
        <TarjetaCuerpo>
          <CargarDxf codigo={codigo} />
        </TarjetaCuerpo>
      </Tarjeta>

      <Tarjeta>
        <TarjetaCabecera
          titulo="DXF del código"
          ayuda={`Lo que descarga Maestranza para cortar, con quién de Diseño subió cada envío y si Maestranza leyó su aviso. Si uno o un envío entero se subió por error, quítalo: queda en el historial.${QUE_DICE_EL_AVISO}`}
        />
        <TarjetaCuerpo className="space-y-3">
          {lecturas === null && archivos.length > 0 && <NoSeLeyoQuienLeyo />}
          {archivos.length === 0 ? (
            <SinDatos compacto titulo="Todavía no hay DXF" descripcion="Carga el primero con el formulario de arriba." />
          ) : (
            <ListaDxf
              archivos={archivos}
              acciones={(d) => <QuitarDxf id={d.id} nombre={d.nombre_archivo} />}
              accionesDeEnvio={(g) => (g.length > 1 ? <QuitarEnvioDxf envio={g[0].envio} descripcion={g[0].descripcion} cuantos={g.length} /> : null)}
              lecturas={lecturas?.dxf}
            />
          )}
        </TarjetaCuerpo>
      </Tarjeta>
    </>
  )
}
