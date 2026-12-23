import { Tarjeta, TarjetaCabecera, TarjetaCuerpo } from '@/components/ui/tarjeta'
import { TableroMateriales } from '@/app/(app)/materiales/atencion/tablero'
import { cargarAtencionMateriales } from '@/lib/datos/atencion-materiales'
import { codigosParaElegir } from '@/lib/datos/codigos-para-elegir'
import { proveedoresParaCompra } from '@/lib/datos/proveedores'
import { dejaSeguir, reglasDeCompras } from '@/lib/datos/reglas-entre-areas'
import { REGLAS_DE_COMPRAS } from '@/lib/dominio/seguir-sin-esperar'
import { puede, type PerfilSesion } from '@/lib/sesion'

export async function AtencionMaterialesDeOrden({ ordenId, perfil, porCodigo = false }: {
  ordenId: string
  perfil: PerfilSesion
  /** Los materiales de la unidad van por su código: sin solicitudes propias, la OT no ofrece pedirlos aquí. */
  porCodigo?: boolean
}) {
  const permisos = {
    verRequerimientos: puede(perfil, ['requerimientos.ver', 'diseno.planos', 'compras.ver', 'almacen.ver']),
    aprobarDiseno: puede(perfil, 'diseno.planos'),
    verExistencias: puede(perfil, 'almacen.ver'),
    verCompras: puede(perfil, 'compras.ver'),
    crearCompra: puede(perfil, 'compras.crear'),
    recibir: puede(perfil, 'almacen.recibir'),
    despachar: puede(perfil, 'almacen.despachar'),
  }
  if (!permisos.verRequerimientos) return null

  const [datos, proveedores, codigos, reglas] = await Promise.all([
    cargarAtencionMateriales(permisos, ordenId),
    // La compra de la OT es de Logística: elige de su padrón (decisión D6); ADMIN, de todos.
    permisos.crearCompra ? proveedoresParaCompra(perfil?.rol.codigo === 'ADMIN' ? undefined : 'logistica') : Promise.resolve([]),
    permisos.crearCompra ? codigosParaElegir() : Promise.resolve(null),
    permisos.recibir ? reglasDeCompras() : Promise.resolve(null),
  ])
  if (porCodigo && datos.lineas.length === 0) return null
  const clavesCompra = Object.fromEntries(
    [...new Set(datos.lineas.map((linea) => linea.requerimiento_id).filter((id): id is string => Boolean(id)))]
      .map((id) => [id, crypto.randomUUID()]),
  )
  const clavesRecepcion = Object.fromEntries(datos.compras.map((compra) => [compra.id ?? '', crypto.randomUUID()]))
  const clavesDespacho = Object.fromEntries(datos.lineas.map((linea) => [linea.detalle_id ?? '', crypto.randomUUID()]))
  const clavesDocumento = Object.fromEntries(
    [...new Set(datos.compras.map((compra) => compra.orden_compra_id).filter((id): id is string => Boolean(id)))]
      .map((id) => [id, crypto.randomUUID()]),
  )

  return <section aria-labelledby="atencion-materiales-titulo" className="space-y-4">
    <Tarjeta>
      <TarjetaCabecera titulo="Atención de materiales de esta OT"
        ayuda="Diseño revisa propuestas, Almacén comprueba stock y despacha, y Logística compra solo cuando falta saldo." />
      <TarjetaCuerpo>
        <h2 id="atencion-materiales-titulo" className="sr-only">Atención de materiales de esta OT</h2>
        {datos.lineas.length === 0 && <p className="text-sm text-texto-suave">
          Esta orden aún no tiene solicitudes. El área que utilizará el insumo lo solicita en esta OT; aquí aparecerá su atención.
        </p>}
      </TarjetaCuerpo>
    </Tarjeta>
    {datos.lineas.length > 0 && <TableroMateriales
      ordenId={ordenId}
      lineas={datos.lineas}
      existencias={datos.existencias}
      compras={datos.compras}
      areas={datos.areas}
      responsables={datos.responsables}
      puedeCrearCompra={permisos.crearCompra}
      puedeAprobarDiseno={permisos.aprobarDiseno}
      puedeRevisarStock={permisos.verExistencias}
      puedeAdjuntarDocumentos={permisos.crearCompra}
      puedeVerCompras={permisos.verCompras}
      puedeRecibir={permisos.recibir}
      puedeDespachar={permisos.despachar}
      clavesCompra={clavesCompra}
      clavesRecepcion={clavesRecepcion}
      recibeSinEntrega={dejaSeguir(reglas?.[REGLAS_DE_COMPRAS.recibirSinEntrega])}
      clavesDespacho={clavesDespacho}
      clavesDocumento={clavesDocumento}
      proveedores={proveedores}
      puedeRegistrarProveedor={puede(perfil, 'proveedores.editar')}
      puedeVerAdquisiciones={puede(perfil, 'adquisiciones.ver')}
      codigos={codigos}
    />}
  </section>
}
