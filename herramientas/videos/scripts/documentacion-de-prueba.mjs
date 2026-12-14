/**
 * La hoja de documentación de prueba que comparten los videos de la entrega 9 de Administración
 * (PR 385): una unidad de la demostración que se fabrica en la planta (un semirremolque sin placa),
 * con datos INVENTADOS y un VIN de prueba de 17 caracteres.
 *
 *   const id = await abrirUnidad(sesion, UNIDAD)   // en la lista, «Registrar la hoja de una unidad»
 *   await llenarHoja(sesion.pagina, dialogo)       // los datos de HOJA
 */
import { enLaBaseDelBanco, pdfConTexto } from './captura.mjs'

/** El semirremolque sin placa de la demostración (su código interno). */
export const UNIDAD = 'VSC_SR_O4_11_26/45'

/** Las medidas salen con dos decimales en la ficha: van como montos inventados, sin moneda. */
export const MEDIDAS = { largo_m: '9.20', ancho_m: '2.60', alto_m: '3.90' }

export const VIN_CORTO = '9A9MW00000T00004' // 16: el sistema lo rechaza
export const VIN = '9A9MW00000T000045' // 17

export const HOJA = {
  producto: '01 SEMIRREMOLQUE TOLVA VOLQUETE DE 24M3',
  tipo_vehiculo: 'SEMIRREMOLQUE',
  categoria: 'O4',
  carroceria: 'VOLQUETE',
  marca: 'METAL WORK',
  modelo: 'NACIONAL',
  color: 'ROJO',
  ...MEDIDAS,
  peso_bruto_kg: '46000',
  peso_neto_kg: '9000',
  ejes: '3',
  ruedas: '12',
  tipo_llanta: 'DUAL - 12 LLANTAS',
  formula_rodante: '3S',
}

export const PDF_DE_PRUEBA = (titulo) => pdfConTexto([titulo, 'Documento de prueba del banco local de Metal Work.'])

/** El id de la unidad por su código interno. */
export function unidadPorCodigo(codigo = UNIDAD) {
  const id = enLaBaseDelBanco(`select id from unidades where codigo_interno = '${codigo}' and activo`)
  if (!id) throw new Error(`La unidad ${codigo} no está en la demostración.`)
  return id
}

/** Llena la hoja de fabricación en la ventana abierta, con el VIN que se le pase. */
export async function llenarHoja(ventana, { vin = VIN, fecha } = {}) {
  await ventana.locator('input[name="actividad"][value="FABRICACION"]').check()
  if (fecha) await ventana.locator('#hoja-fecha').fill(fecha)
  for (const [campo, valor] of Object.entries(HOJA)) await ventana.locator(`#hoja-${campo}`).fill(valor)
  await ventana.locator('#hoja-vin').fill(vin)
}

/** El Tramitador registra la hoja completa de la unidad, fuera de cámara. */
export async function registrarHoja({ pagina, ir }, unidadId) {
  await ir(`/tramites/documentacion/${unidadId}`)
  await pagina.locator('[data-accion="editar-hoja"]').click()
  const ventana = pagina.getByRole('dialog')
  await ventana.waitFor()
  await llenarHoja(ventana)
  await ventana.getByRole('button', { name: 'Guardar la hoja' }).click()
  await ventana.waitFor({ state: 'detached', timeout: 30000 })
  const vin = enLaBaseDelBanco(`select vin from unidad_documentacion where unidad_id = '${unidadId}'`)
  if (vin !== VIN) throw new Error(`La hoja no quedó guardada (${vin}).`)
}

/** Otra unidad de la demostración, de montaje (el camión G9K-284), para la tabla II de PRODUCE. */
export const UNIDAD_DE_MONTAJE = 'PLA_CM_N3_10_26/44'

/**
 * La hoja de montaje, guardada fuera de cámara con la función de la base y la sesión del Tramitador
 * (`set local role authenticated`), como la guarda la pantalla.
 */
export function hojaDeMontajePorSql(unidadId) {
  const quien = enLaBaseDelBanco(`select id from usuarios where correo = 'tramitador.local@metalwork.test'`)
  const datos = JSON.stringify({
    actividad: 'MONTAJE', fecha: enLaBaseDelBanco(`select (now() at time zone 'America/Lima')::date`),
    producto: '01 FURGON TERMICO DE 30 M3', tipo_vehiculo: 'CAMION FURGON', categoria: 'N3', carroceria: 'FURGON',
    marca: 'METAL WORK', modelo: 'FT30', color: 'BLANCO', ...MEDIDAS, peso_bruto_kg: '18000', peso_neto_kg: '7000',
    vin: '9A9MW00000T000044', ejes: '2', ruedas: '6', tipo_origen: 'CAMION', categoria_origen: 'N3', ejes_origen: '2', ruedas_origen: '6',
  })
  enLaBaseDelBanco(`begin;
    select set_config('request.jwt.claims', '${JSON.stringify({ sub: quien, role: 'authenticated' })}', true), set_config('request.jwt.claim.sub', '${quien}', true);
    set local role authenticated;
    select public.guardar_documentacion_unidad('${unidadId}', '${datos}'::jsonb);
    commit;`)
}
