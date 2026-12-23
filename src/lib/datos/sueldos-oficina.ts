import 'server-only'

import { createClient } from '@/lib/supabase/server'

/*
 * Los sueldos de la oficina que Tesorería deposita (migración 20270124100000).
 * RR. HH. los registra en «Pagos de la oficina»; aquí llega lo que hace falta
 * para depositarlos: la función no trae los aportes ni la nota de RR. HH., y la
 * cuenta de la persona, solo mientras está por pagar.
 */

/** El depósito de un sueldo, vigente o anulado. */
export type DepositoDelSueldo = {
  id: string
  fecha_pago: string
  monto: number
  operacion: string | null
  anulado_en: string | null
  motivo_anulacion: string | null
}

export type SueldoDeLaOficina = {
  id: string
  nombre: string
  cargo: string | null
  desde: string
  hasta: string
  /** El sueldo de esos días, ya con sus tardanzas y permisos restados: lo más que se deposita. */
  monto: number
  /** `null` si la persona no tiene cuenta registrada; de los ya pagados no llega. Quien cobra en efectivo la tiene sin número. */
  cuenta: { banco: string | null; tipo_cuenta: string | null; numero_cuenta: string | null; cci: string | null } | null
  /** El depósito vigente, si ya se pagó. */
  pago: DepositoDelSueldo | null
  anulados: DepositoDelSueldo[]
}

/** Los sueldos por pagar y los pagados. Exige `tesoreria.registrar_pagos` (el administrador los ve, sin las cuentas). */
export async function sueldosDeLaOficina(): Promise<SueldoDeLaOficina[]> {
  const supabase = await createClient()
  const sueldos = await supabase.rpc('tesoreria_sueldos_de_la_oficina')
  if (sueldos.error) throw new Error(`No se pudieron leer los sueldos de la oficina: ${sueldos.error.message}`)
  // Los depósitos de esos sueldos, por tandas: pedidos todos de una vez, los que no entran en la respuesta
  // dejarían su sueldo «por pagar» estando pagado.
  const ids = (sueldos.data ?? []).flatMap((s) => (s.id ? [s.id] : []))
  const tandas = await Promise.all(
    Array.from({ length: Math.ceil(ids.length / 150) }, (_, i) =>
      supabase
        .from('oficina_pagos_tesoreria')
        .select('id, pago_id, fecha_pago, monto, operacion, anulado_en, motivo_anulacion')
        .in('pago_id', ids.slice(i * 150, (i + 1) * 150))
        .order('creado_en', { ascending: false }),
    ),
  )
  const porSueldo = new Map<string, DepositoDelSueldo[]>()
  for (const { error } of tandas) if (error) throw new Error(`No se pudieron leer los depósitos de los sueldos: ${error.message}`)
  for (const d of tandas.flatMap((t) => t.data ?? [])) {
    const deposito = {
      id: d.id,
      fecha_pago: d.fecha_pago,
      monto: Number(d.monto),
      operacion: d.operacion,
      anulado_en: d.anulado_en,
      motivo_anulacion: d.motivo_anulacion,
    }
    porSueldo.set(d.pago_id, [...(porSueldo.get(d.pago_id) ?? []), deposito])
  }
  return (sueldos.data ?? []).flatMap((s) => {
    if (!s.id || !s.desde || !s.hasta) return []
    const suyos = porSueldo.get(s.id) ?? []
    return [
      {
        id: s.id,
        nombre: s.nombre ?? 'Persona sin ficha',
        cargo: s.cargo,
        desde: s.desde,
        hasta: s.hasta,
        monto: Number(s.monto),
        cuenta: s.tipo_cuenta || s.numero_cuenta ? { banco: s.banco, tipo_cuenta: s.tipo_cuenta, numero_cuenta: s.numero_cuenta, cci: s.cci } : null,
        pago: suyos.find((d) => !d.anulado_en) ?? null,
        anulados: suyos.filter((d) => d.anulado_en),
      },
    ]
  })
}
