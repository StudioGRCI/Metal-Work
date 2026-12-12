import 'server-only'

import { BUCKET_ACTIVOS } from '@/lib/dominio/activos'
import { diaLima } from '@/lib/format'
import { createClient } from '@/lib/supabase/server'

/*
 * El control de activos (migración 20261213100000). Lo leen Administración
 * (`activos.gestionar`), Tesorería (`activos.pagar` y `activos.ver`),
 * Contabilidad y Gerencia (`activos.ver`): la política `ver_activos` y las de
 * sus tablas piden `activos_ve()`. El select es explícito.
 */


/** Todos los activos, con sus pólizas no anuladas y lo pagado de cada una, para la lista. */
export async function listaDeActivos() {
  const db = await createClient()
  const { data, error } = await db.from('activos')
    .select('id,tipo,descripcion,marca,modelo,anio,color,placa,vin,numero_motor,fecha_adquisicion,valor_adquisicion,moneda,a_cargo_de,notas,estado,baja_motivo,baja_en,creado_en,polizas:activo_polizas(id,tipo,aseguradora,vigente_desde,vigente_hasta,monto,moneda,anulada_en),pagos:activo_pagos(poliza_id,monto,moneda,cancela,anulado_en)')
    .order('estado')
    .order('placa', { nullsFirst: false })
    .order('descripcion')
  if (error) throw new Error(`No se pudieron leer los activos: ${error.message}`)
  return (data ?? []).map((a) => ({
    ...a,
    polizas: (a.polizas ?? []).filter((p) => !p.anulada_en),
    pagos: (a.pagos ?? []).filter((g) => !g.anulado_en).map((g) => ({ ...g, monto: Number(g.monto) })),
  }))
}

export type ActivoDeLaLista = Awaited<ReturnType<typeof listaDeActivos>>[number]

/** Firma los enlaces de los archivos de una vez; el que no está, se marca. */
async function firmar(rutas: string[]) {
  const urls = new Map<string, string>()
  const faltan = new Set<string>()
  const unicas = [...new Set(rutas)]
  if (unicas.length === 0) return { urls, faltan }
  const db = await createClient()
  const firmados = await db.storage.from(BUCKET_ACTIVOS).createSignedUrls(unicas, 600)
  // Sin enlace la fila se ve igual; si falló la tanda entera, no se sabe qué falta y no se dice.
  if (firmados.error) console.error('No se pudieron firmar los archivos de los activos:', firmados.error.message)
  for (const e of firmados.data ?? []) {
    if (e.path && e.signedUrl) urls.set(e.path, e.signedUrl)
    else if (e.path && e.error) faltan.add(e.path)
  }
  return { urls, faltan }
}

export type Archivo = { url: string | null; nombre: string; falta: boolean }

type Cuenta = { puesto: string | null } | null
/**
 * `puesto` es la columna calculada de `usuarios` (migración 109): PostgREST la
 * entrega, pero los tipos generados no la conocen y la dan por error. Se dice aquí qué es.
 */
const cuenta = (u: unknown): Cuenta => (u ?? null) as Cuenta

/** La ficha de un activo: sus datos, sus pólizas, su venta o traspaso, sus documentos y sus pagos, anulados incluidos. */
export async function fichaDeActivo(id: string) {
  const db = await createClient()
  const [activo, polizas, transferencias, documentos, pagos, bajas] = await Promise.all([
    db.from('activos')
      .select('id,tipo,descripcion,marca,modelo,anio,color,placa,vin,numero_motor,fecha_adquisicion,valor_adquisicion,moneda,a_cargo_de,notas,estado,baja_motivo,baja_en,creado_en,creador:usuarios!activos_creado_por_fkey(puesto),baja:usuarios!activos_baja_por_fkey(puesto)')
      .eq('id', id).maybeSingle(),
    db.from('activo_polizas')
      .select('id,tipo,aseguradora,numero,vigente_desde,vigente_hasta,monto,moneda,documento_ruta,documento_nombre,creado_en,anulada_en,motivo_anulacion,registro:usuarios!activo_polizas_registrada_por_fkey(puesto),anulador:usuarios!activo_polizas_anulada_por_fkey(puesto)')
      .eq('activo_id', id).order('vigente_hasta', { ascending: false }).order('creado_en', { ascending: false }),
    db.from('activo_transferencias')
      .select('id,tipo,fecha,adquirente,adquirente_documento,monto,moneda,notaria,notas,creado_en,anulada_en,motivo_anulacion,registro:usuarios!activo_transferencias_registrada_por_fkey(puesto),anulador:usuarios!activo_transferencias_anulada_por_fkey(puesto)')
      .eq('activo_id', id).order('creado_en', { ascending: false }),
    db.from('activo_documentos')
      .select('id,transferencia_id,tipo,titulo,archivo_ruta,archivo_nombre,creado_en,anulado_en,motivo_anulacion,subio:usuarios!activo_documentos_subido_por_fkey(puesto),anulador:usuarios!activo_documentos_anulado_por_fkey(puesto)')
      .eq('activo_id', id).order('creado_en', { ascending: false }),
    db.from('activo_pagos')
      .select('id,poliza_id,transferencia_id,concepto,fecha,monto,moneda,descripcion,cancela,comprobante_ruta,comprobante_nombre,creado_en,anulado_en,motivo_anulacion,registro:usuarios!activo_pagos_registrado_por_fkey(puesto),anulador:usuarios!activo_pagos_anulado_por_fkey(puesto)')
      .eq('activo_id', id).order('fecha', { ascending: false }).order('creado_en', { ascending: false }),
    db.from('activo_bajas')
      .select('id,baja_motivo,baja_en,reactivacion_motivo,reactivado_en,quien_baja:usuarios!activo_bajas_baja_por_fkey(puesto),quien_reactiva:usuarios!activo_bajas_reactivado_por_fkey(puesto)')
      .eq('activo_id', id).order('reactivado_en', { ascending: false }),
  ])
  for (const r of [activo, polizas, transferencias, documentos, pagos, bajas]) {
    if (r.error) throw new Error(`No se pudo leer el activo: ${r.error.message}`)
  }
  if (!activo.data) return null
  const { urls, faltan } = await firmar([
    ...(polizas.data ?? []).flatMap((p) => (p.documento_ruta ? [p.documento_ruta] : [])),
    ...(documentos.data ?? []).map((d) => d.archivo_ruta),
    ...(pagos.data ?? []).map((g) => g.comprobante_ruta),
  ])
  const archivo = (ruta: string | null, nombre: string | null): Archivo | null =>
    ruta ? { url: urls.get(ruta) ?? null, nombre: nombre ?? 'Archivo', falta: faltan.has(ruta) } : null
  const { creador, baja, ...datos } = activo.data
  return {
    activo: { ...datos, creador: cuenta(creador), baja: cuenta(baja) },
    polizas: (polizas.data ?? []).map(({ documento_ruta, documento_nombre, registro, anulador, ...p }) => ({
      ...p,
      registro: cuenta(registro),
      anulador: cuenta(anulador),
      monto: p.monto === null ? null : Number(p.monto),
      documento: archivo(documento_ruta, documento_nombre),
    })),
    transferencias: (transferencias.data ?? []).map(({ registro, anulador, ...t }) => ({
      ...t,
      registro: cuenta(registro),
      anulador: cuenta(anulador),
      monto: t.monto === null ? null : Number(t.monto),
    })),
    documentos: (documentos.data ?? []).map(({ archivo_ruta, archivo_nombre, subio, anulador, ...d }) => ({
      ...d,
      subio: cuenta(subio),
      anulador: cuenta(anulador),
      archivo: archivo(archivo_ruta, archivo_nombre),
    })),
    pagos: (pagos.data ?? []).map(({ comprobante_ruta, comprobante_nombre, registro, anulador, ...g }) => ({
      ...g,
      registro: cuenta(registro),
      anulador: cuenta(anulador),
      monto: Number(g.monto),
      comprobante: archivo(comprobante_ruta, comprobante_nombre),
    })),
    bajas: (bajas.data ?? []).map(({ quien_baja, quien_reactiva, ...b }) => ({ ...b, quienBaja: cuenta(quien_baja), quienReactiva: cuenta(quien_reactiva) })),
  }
}

export type FichaDeActivo = NonNullable<Awaited<ReturnType<typeof fichaDeActivo>>>

/**
 * Lo que pasó con los activos en un rango de días, para el reporte: los pagos y
 * cobros (por el día del pago), las pólizas que vencen, las ventas y traspasos
 * (por su fecha) y las altas. Sin lo anulado.
 */
export async function movimientosDeActivosEntre(primerDia: string, ultimoDia: string) {
  const db = await createClient()
  // Lo que no tiene fecha de adquisición cuenta por el día en que se registró (Lima).
  const desde = `${primerDia}T00:00:00-05:00`
  const hasta = `${ultimoDia}T23:59:59.999-05:00`
  const [pagos, vencen, transferencias, altas, altasSinFecha] = await Promise.all([
    db.from('activo_pagos')
      .select('id,concepto,fecha,monto,moneda,descripcion,comprobante_nombre,creado_en,activo:activos!activo_pagos_activo_id_fkey(placa,vin,descripcion,marca,modelo),registro:usuarios!activo_pagos_registrado_por_fkey(puesto),poliza:activo_polizas!activo_pagos_poliza_id_fkey(aseguradora,numero)')
      .is('anulado_en', null).gte('fecha', primerDia).lte('fecha', ultimoDia).order('fecha').order('creado_en').limit(5000),
    db.from('activo_polizas')
      .select('id,tipo,aseguradora,numero,vigente_desde,vigente_hasta,monto,moneda,activo:activos!activo_polizas_activo_id_fkey(placa,vin,descripcion,marca,modelo,estado),registro:usuarios!activo_polizas_registrada_por_fkey(puesto)')
      .is('anulada_en', null).gte('vigente_hasta', primerDia).lte('vigente_hasta', ultimoDia).order('vigente_hasta').limit(5000),
    db.from('activo_transferencias')
      .select('id,tipo,fecha,adquirente,adquirente_documento,monto,moneda,notaria,activo:activos!activo_transferencias_activo_id_fkey(placa,vin,descripcion,marca,modelo),registro:usuarios!activo_transferencias_registrada_por_fkey(puesto)')
      .is('anulada_en', null).gte('fecha', primerDia).lte('fecha', ultimoDia).order('fecha').limit(5000),
    db.from('activos')
      .select('id,tipo,descripcion,marca,modelo,placa,vin,fecha_adquisicion,valor_adquisicion,moneda,creado_en,creador:usuarios!activos_creado_por_fkey(puesto)')
      .gte('fecha_adquisicion', primerDia).lte('fecha_adquisicion', ultimoDia).order('fecha_adquisicion').limit(5000),
    db.from('activos')
      .select('id,tipo,descripcion,marca,modelo,placa,vin,fecha_adquisicion,valor_adquisicion,moneda,creado_en,creador:usuarios!activos_creado_por_fkey(puesto)')
      .is('fecha_adquisicion', null).gte('creado_en', desde).lte('creado_en', hasta).order('creado_en').limit(5000),
  ])
  for (const r of [pagos, vencen, transferencias, altas, altasSinFecha]) {
    if (r.error) throw new Error(`No se pudieron leer los movimientos de los activos: ${r.error.message}`)
  }
  return {
    pagos: (pagos.data ?? []).map(({ registro, ...g }) => ({ ...g, registro: cuenta(registro), monto: Number(g.monto) })),
    // Como la pantalla: lo que vence de un activo vendido, traspasado o dado de baja ya no se vigila.
    vencen: (vencen.data ?? []).filter((p) => p.activo?.estado === 'EN_USO')
      .map(({ registro, ...p }) => ({ ...p, registro: cuenta(registro), monto: p.monto === null ? null : Number(p.monto) })),
    transferencias: (transferencias.data ?? []).map(({ registro, ...t }) => ({ ...t, registro: cuenta(registro), monto: t.monto === null ? null : Number(t.monto) })),
    altas: [...(altas.data ?? []), ...(altasSinFecha.data ?? [])].map(({ creador, ...a }) => ({
      ...a,
      creador: cuenta(creador),
      dia: a.fecha_adquisicion ?? diaLima(a.creado_en),
      valor_adquisicion: a.valor_adquisicion === null ? null : Number(a.valor_adquisicion),
    })),
  }
}
