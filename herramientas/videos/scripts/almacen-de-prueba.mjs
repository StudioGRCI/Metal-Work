/**
 * Lo INVENTADO de los videos de Almacén y Logística de los PR 412, 423 y 431: un saldo en el estante, un
 * ingreso anotado a mano y el proveedor de cada material. Todo en el banco local. Lo que un puesto hace en
 * el sistema se hace con la función de la base y la sesión de ese puesto (nunca ADMIN); lo que solo deja
 * el estante como un día cualquiera, con `enLaBaseDelBanco`.
 */
import { enLaBaseDelBanco, entrar } from './captura.mjs'

export const VENTANA = '[role="dialog"]:not([data-nextjs-dialog])'
/** El de la demostración, inventado: el catálogo trae el nombre real de cada proveedor. */
export const PROVEEDOR = 'FERRETERÍA INDUSTRIAL SAN JORGE E.I.R.L.'

const comillas = (texto) => `'${String(texto).replace(/'/g, "''")}'`

/** Todo material que ya dice su proveedor pasa a decir el de la demostración. */
export function proveedoresDePrueba() {
  enLaBaseDelBanco(
    `update public.catalogo_almacen_fuente set proveedor_original = ${comillas(PROVEEDOR)}
      where nullif(btrim(proveedor_original), '') is not null and proveedor_original <> ${comillas(PROVEEDOR)}`,
  )
}

/** A este material se le compra a ese proveedor: así lo dice el catálogo en el banco. */
export const proveedorDe = (material) =>
  enLaBaseDelBanco(
    `insert into public.catalogo_almacen_fuente (fila_excel, material_id, codigo_original, descripcion_original, familia_original, proveedor_original)
     select (select max(fila_excel) + 1 from public.catalogo_almacen_fuente), m.id, m.codigo, m.descripcion, c.nombre, ${comillas(PROVEEDOR)}
       from public.materiales m join public.categorias_material c on c.id = m.categoria_id
      where m.id = '${material.id}' and not exists (select 1 from public.catalogo_almacen_fuente f where f.material_id = m.id)`,
  )

/** El material de ese código, como lo tiene el banco. Se detiene si no está. */
export function materialDelBanco(codigo) {
  const fila = enLaBaseDelBanco(
    `select m.id || '|' || u.codigo || '|' || m.unidad_pendiente || '|' || m.activo || '|' ||
            public.saldo_material_interno(m.id)::numeric(14,3) || '|' || m.descripcion
       from public.materiales m join public.unidades_medida u on u.id = m.unidad_medida_id where m.codigo = ${comillas(codigo)}`,
  )
  if (!fila) throw new Error(`No está el material ${codigo} en el banco: prepararlo de nuevo.`)
  const [id, unidad, porConfirmar, activo, saldo, ...nombre] = fila.split('|')
  return { id, codigo, unidad, porConfirmar: porConfirmar === 'true', activo: activo === 'true', saldo: Number(saldo), nombre: nombre.join('|') }
}

/** `sql` con la sesión del puesto, con su rol y su permiso, no como dueño de las tablas. */
export function comoPuesto(puesto, sql) {
  const id = enLaBaseDelBanco(`select id from public.usuarios where correo = '${puesto}.local@metalwork.test'`)
  if (!id) throw new Error(`Falta la cuenta ${puesto}.local@metalwork.test en el banco.`)
  return enLaBaseDelBanco(
    `begin;
     do $$ begin
       perform set_config('request.jwt.claim.sub', '${id}', true), set_config('request.jwt.claim.role', 'authenticated', true),
               set_config('request.jwt.claims', '{"sub":"${id}","role":"authenticated"}', true);
     end $$;
     set local role authenticated;
     ${sql};
     commit;`,
  )
}

/** Almacén registra un ingreso sin OC, con el precio que anotó a mano (o sin precio). */
export const ingresoAMano = (material, cantidad, documento, precio = null) =>
  comoPuesto(
    'almacen',
    `select public.registrar_ingreso_almacen(gen_random_uuid(), '${material.id}', ${cantidad}, 'INGRESO_GENERAL', ${comillas(documento)}, ${precio ?? 'null'}, 'PEN', null)`,
  )

/** Lo que ya estaba en el estante de antes: un ingreso de hace unos días, sin precio. */
export const yaHabia = (material, cantidad, dias = 20) =>
  enLaBaseDelBanco(
    `insert into public.movimientos_materiales (id, tipo, material_id, cantidad, origen, documento_referencia, registrado_por, registrado_en)
     select gen_random_uuid(), 'INGRESO', '${material.id}', ${cantidad}, 'INGRESO_GENERAL', 'Inventario inicial', u.id, now() - interval '${dias} days'
       from public.usuarios u where u.correo = 'almacen.local@metalwork.test'`,
  )

/**
 * Lo que alguien contó antes de que el sistema preguntara en qué unidad (PR 431): deja saldo y la unidad
 * sigue por confirmar. Con un ingreso (`yaHabia`) no sirve: la base ya no deja cambiarla, ni contando 0.
 */
export const yaContado = (material, cantidad, dias = 20) =>
  enLaBaseDelBanco(
    `insert into public.conteos_inventario (id, material_id, cantidad_fisica, ajuste, saldo_antes, motivo, registrado_por, registrado_en)
     select gen_random_uuid(), '${material.id}', ${cantidad}, ${cantidad}, 0, 'Inventario inicial del almacén.', u.id, now() - interval '${dias} days'
       from public.usuarios u where u.correo = 'almacen.local@metalwork.test'`,
  )

/** Una entrega de hace unos días: Almacén se la dio a `quien` para la unidad de esa placa. */
export const seEntrego = (material, cantidad, placa, quien, dias) =>
  enLaBaseDelBanco(
    `insert into public.movimientos_materiales (id, tipo, material_id, cantidad, origen, unidad_id, recibido_por_nombre, documento_referencia, registrado_por, registrado_en)
     select gen_random_uuid(), 'SALIDA', '${material.id}', ${cantidad}, 'SALIDA_GENERAL', un.id, ${comillas(quien)}, 'Vale de salida', u.id, now() - interval '${dias} days'
       from public.usuarios u, public.unidades un where u.correo = 'almacen.local@metalwork.test' and un.placa = ${comillas(placa)}`,
  )

/**
 * Fuera de cámara, Almacén le pone una foto a cada material, con su cuenta y en su pantalla. La foto es un
 * dibujo (nunca una real): `dibujos` es `{ código: svg }`, sobre un lienzo de 600 por 450.
 */
export async function ponerFotos(formato, dibujos) {
  const { pagina, contexto, ir } = await entrar('almacen', formato)
  const lienzo = await contexto.newPage()
  await lienzo.setViewportSize({ width: 600, height: 450 })
  for (const [codigo, dibujo] of Object.entries(dibujos)) {
    await ir(`/almacen/inventario?q=${encodeURIComponent(codigo)}`)
    const fila = pagina.locator(`tr[data-material="${codigo}"]`)
    await fila.waitFor()
    if (await fila.locator('[data-foto-material="con"]').count()) continue
    await lienzo.setContent(`<body style="margin:0"><svg xmlns="http://www.w3.org/2000/svg" width="600" height="450" style="display:block"><rect width="600" height="450" fill="#eef1f4"/>${dibujo}</svg></body>`)
    const buffer = await lienzo.screenshot({ type: 'jpeg', quality: 88 })
    await fila.locator('[data-foto-material="sin"]').click()
    const ventana = pagina.locator(VENTANA)
    await ventana.locator('input[type="file"]:not([capture])').setInputFiles({ name: 'foto.jpg', mimeType: 'image/jpeg', buffer })
    await ventana.getByRole('button', { name: 'Guardar la foto' }).and(pagina.locator(':enabled')).click({ timeout: 30000 })
    await ventana.waitFor({ state: 'detached', timeout: 30000 })
    await fila.locator('[data-foto-material="con"]').waitFor({ timeout: 30000 })
  }
  await contexto.close()
}
