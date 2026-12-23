import { BuscadorSimple } from '@/components/estructura/buscador-simple'
import { EncabezadoPagina } from '@/components/estructura/encabezado-pagina'
import { Paginacion } from '@/components/estructura/paginacion'
import { PastillaFiltro } from '@/components/estructura/pastilla-filtro'
import { SinDatos } from '@/components/ui/tabla'
import { Tarjeta } from '@/components/ui/tarjeta'
import { codigosConSuImagen, enlacesDeImagenes, type CodigoConSuImagen } from '@/lib/datos/imagenes-de-codigo'
import { coincide, palabrasDeBusqueda } from '@/lib/dominio/busqueda'
import { llaveParecido } from '@/lib/dominio/codigos-internos'
import { cantidad, fecha } from '@/lib/format'
import { exigirPermiso } from '@/lib/sesion'

import { Galeria } from './galeria'

export const metadata = { title: 'Diseños por código' }

const RUTA = '/tramites/disenos'
/** Cuántas tarjetas se pintan por página: divisible entre 2, 3 y 4 columnas. */
const POR_PAGINA = 24

const FILTROS: Record<string, { etiqueta: string; cumple: (c: CodigoConSuImagen) => boolean }> = {
  sin: { etiqueta: 'Sin diseño', cumple: (c) => c.imagen === null },
  con: { etiqueta: 'Con diseño', cumple: (c) => c.imagen !== null },
}

/**
 * «Diseños por código»: el Tramitador le pone a cada código interno su diseño,
 * una imagen o el PDF del plano (pedido de StudioGRCI, 2026-12-23, migración
 * 20261231100000). Los demás puestos lo ven donde buscan el código: Códigos
 * internos, Diseño, Planos y etapas, Seguimiento y la documentación de la unidad.
 */
export default async function PaginaDisenosPorCodigo({ searchParams }: PageProps<'/tramites/disenos'>) {
  const perfil = await exigirPermiso('tramites.gestionar')
  const params = await searchParams
  const q = typeof params.q === 'string' ? params.q.trim() : ''
  const filtro = typeof params.ver === 'string' && Object.hasOwn(FILTROS, params.ver) ? params.ver : null

  const todos = await codigosConSuImagen()
  const llave = llaveParecido(q)
  const palabras = palabrasDeBusqueda(q)
  const buscados = q
    ? todos.filter(
        (c) =>
          c.codigo.includes(q.toUpperCase()) ||
          (llave && llaveParecido(c.codigo).includes(llave)) ||
          coincide(palabras, [c.codigo, c.placa, c.vehiculo, c.carroceria, c.cliente]),
      )
    : todos
  const codigos = filtro ? buscados.filter(FILTROS[filtro].cumple) : buscados
  const paginas = Math.max(1, Math.ceil(codigos.length / POR_PAGINA))
  const pagina = Math.min(Math.max(1, Math.trunc(Number(params.pagina)) || 1), paginas)
  const mostrar = codigos.slice((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA)
  // Solo se firman los de esta página.
  const enlaces = await enlacesDeImagenes(mostrar.flatMap((c) => (c.imagen ? [c.imagen.ruta] : [])))
  const conDiseno = todos.filter(FILTROS.con.cumple).length

  return (
    <>
      <EncabezadoPagina
        titulo="Diseños por código"
        descripcion={todos.length > 0 ? `${cantidad(conDiseno)} de ${cantidad(todos.length)} códigos con su diseño.` : undefined}
        ayuda="El diseño de cada código interno, para reconocer la unidad sin leer el código: el PDF del plano o una imagen. Lo pones aquí o en la documentación de la unidad, y cada puesto lo ve donde busca el código. La supervisión de un área ve solo la primera hoja del PDF. Al cambiarlo o quitarlo, el anterior queda guardado como registro."
        migas={[{ titulo: 'Trámites', ruta: '/tramites' }, { titulo: 'Diseños por código' }]}
      />
      <div className="space-y-5">
        <div className="space-y-3">
          <BuscadorSimple ruta={RUTA} etiqueta="Buscar código interno" marcador="Código, placa, vehículo o cliente" />
          <PastillaFiltro
            ruta={RUTA}
            clave="ver"
            params={params}
            activo={filtro}
            etiqueta="Qué códigos mostrar"
            opciones={[
              { valor: null, etiqueta: `Todos (${cantidad(buscados.length)})` },
              ...Object.entries(FILTROS).map(([valor, f]) => ({ valor, etiqueta: `${f.etiqueta} (${cantidad(buscados.filter(f.cumple).length)})` })),
            ]}
          />
        </div>
        <Galeria
          // Otra búsqueda, filtro o página es otra lista: lo dicho de la anterior no pasa a ella.
          key={[q, filtro, params.pagina].join('|')}
          ruta={RUTA}
          cuentaId={perfil.id}
          vacia={
            <Tarjeta>
              <SinDatos enTabla={false} {...vacio(todos.length, q, filtro)} />
            </Tarjeta>
          }
          codigos={mostrar.map((c) => ({
            codigo: c.codigo,
            unidad: [c.placa, c.vehiculo].filter(Boolean).join(' · ') || null,
            carroceria: c.carroceria,
            cliente: c.cliente,
            registrada: c.registrada,
            imagen: c.imagen ? { ...c.imagen, url: enlaces[c.imagen.ruta] ?? null } : null,
            puesto: c.imagen_en ? `${c.imagen?.pdf ? 'Plano en PDF, puesto' : 'Puesto'} el ${fecha(c.imagen_en)}${c.imagen_de ? ` por ${c.imagen_de}` : ''}` : null,
          }))}
        />
      </div>
      <Paginacion ruta={RUTA} pagina={pagina} paginas={paginas} total={codigos.length} porPagina={POR_PAGINA} params={params} />
    </>
  )
}

function vacio(total: number, q: string, filtro: string | null): { titulo: string; descripcion: string } {
  if (total === 0) {
    return {
      titulo: 'Todavía no hay códigos internos',
      descripcion: 'Aparecen aquí apenas una unidad se registra con su código, o un requerimiento, un plano o un reporte lleva uno.',
    }
  }
  if (!q && filtro === 'sin') return { titulo: 'Todos los códigos tienen su diseño', descripcion: 'Los ves en «Todos». El próximo código que entre aparece aquí.' }
  if (!q && filtro === 'con') return { titulo: 'Ningún código tiene su diseño todavía', descripcion: 'Elige «Todos» y toca «Poner el diseño» en el código.' }
  return {
    titulo: 'Ningún código con esta búsqueda o filtro',
    descripcion: filtro ? 'Borra la búsqueda o quita el filtro con «Todos».' : 'Prueba con el código, la placa, el vehículo o el cliente.',
  }
}
