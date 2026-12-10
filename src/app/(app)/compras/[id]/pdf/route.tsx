import { renderToBuffer } from '@react-pdf/renderer'
import { NextResponse } from 'next/server'

import { DocumentoCompraMateriales, type LineaCompraPdf } from '@/lib/documentos/compra-materiales'
import { leerLogoDocumento } from '@/lib/documentos/logo'
import { nombreDeOc } from '@/lib/dominio/adquisiciones'
import { CODIGO_FIJO_OFICINA, CODIGO_SIN_AVANCE, noEsUnidad } from '@/lib/dominio/codigos-internos'
import { APROBACION_COMPRA, compraConPdf, cuentaParaCompra } from '@/lib/dominio/proveedores'
import { exigirPermiso } from '@/lib/sesion'
import { createClient } from '@/lib/supabase/server'

/** El nombre de quien firma, en mayúsculas como el resto del papel. */
function nombreDe(u: { nombres: string; apellidos: string } | null) {
  const nombre = u ? `${u.nombres} ${u.apellidos}`.trim() : ''
  return nombre ? nombre.toUpperCase() : null
}

/**
 * El motivo en texto, para que el navegador lo muestre. Era JSON y el enlace
 * llevaba `download`: si Gerencia rechazaba la OC con la lista ya abierta, el
 * toque en «PDF» bajaba un «pdf.json» vacío o fallaba sin decir nada.
 */
const texto = (mensaje: string, status: number) =>
  new NextResponse(mensaje, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'private, no-store' } })

/** Para el archivo: mayúsculas sin tildes, y lo que no es letra ni número, un guion. */
const paraArchivo = (texto: string) =>
  texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')

/**
 * «MW-PROVEEDOR-OC-0001.pdf»: así lo guarda Logística, por proveedor (pedido de
 * DKS, 2026-12-10). El número pierde su «-MW» final, que ya va delante. La de
 * antes de la serie lleva la referencia del proveedor, y la que espera a
 * Gerencia, «-POR-APROBAR».
 */
function nombreDelArchivo(c: { proveedor: string; numero: string | null; referencia: string; aprobacion: string }) {
  const proveedor = paraArchivo(c.proveedor).slice(0, 60).replace(/-+$/, '') || 'PROVEEDOR'
  const oc = c.numero ? paraArchivo(c.numero).replace(/-MW$/, '') : `OC-SIN-NUMERO-REF-${paraArchivo(c.referencia)}`
  return `MW-${proveedor}-${oc}${c.aprobacion === 'POR_APROBAR' ? '-POR-APROBAR' : ''}.pdf`
}

/** Las líneas que guardó la OC al anularse, en el orden en que las guardó la base. */
function lineasAnuladas(guardadas: unknown, codigo: string | null): LineaCompraPdf[] {
  if (!Array.isArray(guardadas)) return []
  return guardadas.map((x, i) => {
    const l = (x ?? {}) as Record<string, unknown>
    const cadena = (v: unknown) => (typeof v === 'string' ? v : '')
    const orden = cadena(l.orden)
    return {
      id: `anulada-${i}`,
      codigo: cadena(l.material_codigo),
      material: cadena(l.material),
      unidad: cadena(l.unidad),
      cantidad: Number(l.cantidad ?? 0),
      precio: l.precio_unitario === null || l.precio_unitario === undefined ? null : Number(l.precio_unitario),
      // Las anuladas antes de la migración 20261203510000 no lo guardaron: todas iban sin IGV.
      precioConIgv: l.precio_con_igv === null || l.precio_con_igv === undefined ? null : Number(l.precio_con_igv),
      destino: cadena(l.destino) || [orden ? `OT ${orden}` : null, codigo].filter(Boolean).join(' · ') || 'ALMACÉN',
    }
  })
}

export async function GET(_request: Request, context: RouteContext<'/compras/[id]/pdf'>) {
  await exigirPermiso(['compras.ver', 'almacen.recibir', 'compras.directa_area'])
  const { id } = await context.params
  const db = await createClient()
  const logo = leerLogoDocumento()
  const [compra, detalles] = await Promise.all([
    db
      .from('ordenes_compra_materiales')
      .select(
        'id, numero, referencia, proveedor, proveedor_id, fecha_estimada, condicion_pago, dias_credito, moneda, aprobacion, con_factura, codigo_interno, motivo, origen, recojo, area_id, area:areas!ordenes_compra_materiales_area_id_fkey(nombre), creado_en, aprobado_en, anulada_en, motivo_anulacion, lineas_anuladas, anulador:usuarios!ordenes_compra_materiales_anulada_por_fkey(nombres, apellidos), emisor:usuarios!ordenes_compra_materiales_creado_por_fkey(nombres, apellidos), padron:proveedores(tipo_documento, numero_documento, direccion, direccion_recojo, telefono, contacto)',
      )
      .eq('id', id)
      .maybeSingle(),
    db
      .from('orden_compra_material_detalles')
      .select('id, cantidad, precio_unitario, precio_con_igv, requerimiento_detalle_id, material_id')
      .eq('orden_compra_id', id)
      .order('id'),
  ])
  if (compra.error || detalles.error) return texto('No se pudo leer la compra.', 500)
  if (!compra.data) return texto('La compra no está disponible.', 404)
  const c = compra.data
  // La de antes de la serie no tiene número: su referencia es la cotización del
  // proveedor y no se escribe donde va el número (en el papel sale «SIN NÚMERO»).
  const titulo = nombreDeOc(c)
  // La rechazada no sale en papel: sus líneas volvieron a quedar por comprar.
  // La por aprobar sí, con la marca POR APROBAR, para que Logística la revise
  // sin esperar (sin ella, Logística no podía descargar las OC recién hechas:
  // 2026-12-09). La anulada también, con su marca: es la evidencia de lo que se
  // le pidió y de por qué ya no va.
  if (!compraConPdf(c.aprobacion)) {
    return texto(`La compra ${titulo} no se puede descargar: ${APROBACION_COMPRA[c.aprobacion]?.descripcion ?? 'no está disponible.'}`, 409)
  }

  // Dos clases de línea: la que atiende un requerimiento de una OT y la de la
  // compra directa, que va al almacén y nombra el material sin pasar por una OT.
  const ids = (detalles.data ?? []).flatMap((d) => (d.requerimiento_detalle_id ? [d.requerimiento_detalle_id] : []))
  const directos = (detalles.data ?? []).flatMap((d) => (!d.requerimiento_detalle_id && d.material_id ? [d.material_id] : []))
  const [lineas, materiales, cuentas, insumos, montos] = await Promise.all([
    ids.length
      ? db.from('v_atencion_materiales').select('detalle_id, numero_ot, material, material_codigo, unidad').in('detalle_id', ids)
      : Promise.resolve({ data: [], error: null }),
    directos.length
      ? db.from('materiales').select('id, codigo, descripcion, unidad:unidades_medida(codigo)').in('id', directos)
      : Promise.resolve({ data: [], error: null }),
    // El RLS decide: sin `proveedores.ver_cuentas` llega vacía y la orden sale sin cuenta.
    c.proveedor_id
      ? db.from('proveedor_cuentas').select('banco, numero_cuenta, titular, moneda').eq('proveedor_id', c.proveedor_id).eq('activo', true).order('creado_en')
      : Promise.resolve({ data: [], error: null }),
    // Los insumos de RQ que compra cada línea: el destino es el código de cada uno.
    // La OC de un área administrativa no cubre RQ, y RR. HH. no tiene los permisos de la función.
    c.area_id ? Promise.resolve({ data: [], error: null }) : db.rpc('insumos_de_compras', { p_ids: [c.id] }),
    // Subtotal, IGV y total salen de la misma cuenta que usan Tesorería y
    // Contabilidad. La anulada ya no tiene líneas: los suyos salen de las que guardó.
    c.aprobacion === 'ANULADA' ? Promise.resolve({ data: [], error: null }) : db.rpc('montos_de_compras', { p_ids: [c.id] }),
  ])
  if (lineas.error || materiales.error || cuentas.error || insumos.error) {
    return texto('No se pudieron identificar los insumos.', 500)
  }
  if (montos.error) return texto('No se pudo calcular el total de la compra.', 500)
  const monto = (montos.data ?? [])[0]
  if (c.aprobacion !== 'ANULADA' && (detalles.data ?? []).length > 0 && !monto) {
    return texto('No se pudo calcular el total de la compra.', 500)
  }
  const porId = new Map((lineas.data ?? []).map((l) => [l.detalle_id, l]))
  const porMaterial = new Map((materiales.data ?? []).map((m) => [m.id, m]))
  if (ids.some((d) => !porId.has(d))) {
    return texto('No tienes acceso a todas las solicitudes de esta compra.', 403)
  }

  const codigo = c.codigo_interno?.trim() || null
  // «CÓDIGO · RQ-…» por cada código de los insumos de la línea, si la OC junta varios RQ.
  const destinoPorLinea = new Map<string, Map<string, Set<string>>>()
  for (const i of insumos.data ?? []) {
    if (!i.detalle_id || !i.codigo_interno || !i.requerimiento) continue
    const porCodigo = destinoPorLinea.get(i.detalle_id) ?? new Map<string, Set<string>>()
    porCodigo.set(i.codigo_interno, (porCodigo.get(i.codigo_interno) ?? new Set()).add(i.requerimiento))
    destinoPorLinea.set(i.detalle_id, porCodigo)
  }
  const destinoDeInsumos = (detalle: string) => {
    const porCodigo = destinoPorLinea.get(detalle)
    if (!porCodigo) return null
    return [...porCodigo].map(([cod, rqs]) => `${cod} · ${[...rqs].sort().join(', ')}`).join('; ')
  }
  // La anulada soltó sus líneas al anularse: salen de las que guardó (`lineas_anuladas`).
  const anuladas = c.aprobacion === 'ANULADA' ? lineasAnuladas(c.lineas_anuladas, codigo) : null
  const filas: LineaCompraPdf[] = anuladas ?? (detalles.data ?? []).map((d) => {
    if (d.requerimiento_detalle_id) {
      const l = porId.get(d.requerimiento_detalle_id)
      return {
        id: d.id,
        codigo: l?.material_codigo ?? '',
        material: l?.material ?? '',
        unidad: l?.unidad ?? '',
        cantidad: Number(d.cantidad),
        precio: d.precio_unitario === null ? null : Number(d.precio_unitario),
        precioConIgv: d.precio_con_igv === null ? null : Number(d.precio_con_igv),
        destino: [l?.numero_ot ? `OT ${l.numero_ot}` : null, codigo].filter(Boolean).join(' · ') || '—',
      }
    }
    const m = d.material_id ? porMaterial.get(d.material_id) : undefined
    return {
      id: d.id,
      codigo: m?.codigo ?? '',
      material: m?.descripcion ?? '',
      unidad: m?.unidad?.codigo ?? '',
      cantidad: Number(d.cantidad),
      precio: d.precio_unitario === null ? null : Number(d.precio_unitario),
      precioConIgv: d.precio_con_igv === null ? null : Number(d.precio_con_igv),
      destino: destinoDeInsumos(d.id) ?? codigo ?? 'ALMACÉN',
    }
  })

  // Para quién es: por el código interno de cada línea, el mismo que dice su
  // destino (el de sus insumos primero: el RQ pudo corregir el suyo después de
  // emitida la OC). OFICINA es lo de la oficina (el RQA de Administración, la
  // directa con código OFICINA, la del área); PLANTA o una unidad es
  // producción, como la línea de una OT. Sin código, la del área es de su
  // oficina y la demás, del taller.
  const codigosDeLinea: string[][] = anuladas
    ? (Array.isArray(c.lineas_anuladas) ? c.lineas_anuladas : []).map((x) => {
        const l = (x ?? {}) as Record<string, unknown>
        // «CÓDIGO · RQ-…; CÓDIGO · RQ-…», como lo guardó la base al anular.
        if (typeof l.destino === 'string' && l.destino.trim()) return l.destino.split('; ').map((p) => p.split(' · ')[0])
        if (typeof l.orden === 'string' && l.orden) return [CODIGO_SIN_AVANCE]
        return codigo ? [codigo] : []
      })
    : (detalles.data ?? []).map((d) => {
        if (d.requerimiento_detalle_id) return [CODIGO_SIN_AVANCE]
        const porCodigo = destinoPorLinea.get(d.id)
        return porCodigo ? [...porCodigo.keys()] : codigo ? [codigo] : []
      })
  const codigos = codigosDeLinea.flat().map((x) => x.trim().toUpperCase())
  const deOficina = codigos.filter((x) => x === CODIGO_FIJO_OFICINA.codigo).length
  const para: 'PRODUCCION' | 'OFICINA' | 'AMBAS' =
    codigos.length === 0
      ? c.area_id ? 'OFICINA' : 'PRODUCCION'
      : deOficina === codigos.length ? 'OFICINA' : deOficina > 0 ? 'AMBAS' : 'PRODUCCION'
  // Para la nota de la OC del área que no es de su oficina: para una unidad o para la planta.
  const paraUnaUnidad = codigos.some((x) => x !== CODIGO_FIJO_OFICINA.codigo && !noEsUnidad(x))

  const divisa = c.moneda === 'USD' ? 'USD' : 'PEN'
  const cuenta = cuentaParaCompra(cuentas.data ?? [], divisa)
  const padron = c.padron
  const buffer = await renderToBuffer(
    <DocumentoCompraMateriales
      logo={await logo}
      lineas={filas}
      montos={monto ? { subtotal: Number(monto.subtotal), igv: Number(monto.igv), total: Number(monto.total) } : null}
      compra={{
        numero: c.numero,
        referenciaProveedor: c.referencia,
        emitida: c.creado_en,
        entrega: c.fecha_estimada,
        condicion: c.condicion_pago,
        dias: c.dias_credito,
        divisa,
        conFactura: c.con_factura,
        motivo: c.motivo,
        aprobada: c.aprobado_en !== null,
        emitidaPor: nombreDe(c.emisor),
        aprobadaEn: c.aprobado_en,
        recojo: c.recojo !== null,
        areaQueRecibe: c.area?.nombre ?? null,
        para,
        paraUnaUnidad,
        porAprobar: c.aprobacion === 'POR_APROBAR',
        proveedor: {
          nombre: c.proveedor,
          documento: padron ? `${padron.tipo_documento} ${padron.numero_documento}` : null,
          direccion: padron?.direccion ?? null,
          direccionRecojo: padron?.direccion_recojo ?? null,
          telefono: padron?.telefono ?? null,
          contacto: padron?.contacto ?? null,
        },
        cuenta: cuenta ? { banco: cuenta.banco, titular: cuenta.titular, numero: cuenta.numero_cuenta, moneda: cuenta.moneda } : null,
        anulacion:
          c.aprobacion === 'ANULADA' && c.anulada_en
            ? { en: c.anulada_en, por: nombreDe(c.anulador), motivo: c.motivo_anulacion ?? '' }
            : null,
      }}
    />,
  )
  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${nombreDelArchivo(c)}"`,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}
