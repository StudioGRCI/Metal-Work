/**
 * Recorre, pantalla por pantalla, lo que tiene un puesto: para los videos de
 * recorrido de los puestos que ya existían, que muestran todo su menú como su
 * manual. No registra nada: abre la ventana de un botón y la cierra con Escape.
 *
 *   const { pagina, ir, tomar } = await abrir({ video: import.meta.url, formato, cuenta: 'ventas', tapar: taparDatos })
 *   await recorrer({ pagina, ir, tomar }, [
 *     { n: '02', ruta: '/cotizaciones/pdf', menu: 'Cotización', boton: 'Subir cotización', ventana: true },
 *   ])
 *
 * Cada pantalla da hasta cuatro capturas, que el guion usa por nombre:
 *   NN-menu      la pantalla, con su enlace del menú y su título resaltados;
 *   NN-ayuda     el «Para qué sirve» abierto (si la pantalla lo tiene);
 *   NN-boton     el botón principal (si se dio `boton`);
 *   NN-ventana   la ventana de ese botón, abierta y sin llenar (si `ventana`).
 * `filas` (opcional) resalta el primer renglón de la lista: `{ filas: 'tbody tr' }`.
 */

/** Lo que una pantalla de dinero o de personal trae y el video no muestra: sale borroso. */
export const taparDatos = (pagina) =>
  pagina.locator('main').getByText(/(S\/|US\$)\s*-?[\d.,]+|(?<![\w/-])\d{8}(?![\w/-])|(?<![\w/-])\d{11}(?![\w/-])|(?<![\w/-])9\d{2} ?\d{3} ?\d{3}(?![\w/-])|@[a-z0-9-]+\.[a-z.]+/i)

export async function recorrer({ pagina, ir, tomar }, pantallas) {
  const nav = pagina.locator('nav[aria-label="Menú principal"]')
  const main = pagina.locator('main')
  const hechas = []
  for (const p of pantallas) {
    await ir(p.ruta)
    await pagina.waitForTimeout(600)
    // Si el enlace está en un grupo plegado, se despliega.
    let enlace = nav.getByRole('link', { name: p.menu instanceof RegExp ? p.menu : new RegExp(`^${p.menu.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`) }).first()
    if (!(await enlace.isVisible())) {
      for (const g of await nav.locator('button[aria-expanded="false"]').all()) await g.click().catch(() => {})
      await pagina.waitForTimeout(300)
    }
    await enlace.scrollIntoViewIfNeeded()
    const titulo = main.locator('h1').first()
    await tomar(`${p.n}-menu`, { menu: enlace, titulo }, { arriba: titulo })
    hechas.push(`${p.n}-menu`)
    const ayudaBtn = main.locator('[data-ayuda]').first()
    if (await ayudaBtn.count()) {
      await ayudaBtn.click()
      const id = await ayudaBtn.getAttribute('aria-controls')
      const texto = pagina.locator(`[id="${id}"]`)
      await texto.waitFor({ state: 'visible', timeout: 4000 })
      // Un «Para qué sirve» más alto que la pantalla: se enmarca el título, con el texto abierto debajo.
      await tomar(`${p.n}-ayuda`, { ayuda: texto }, { arriba: titulo }).catch(() => tomar(`${p.n}-ayuda`, { ayuda: titulo }, { arriba: titulo }))
      hechas.push(`${p.n}-ayuda`)
      await ayudaBtn.click()
      await pagina.waitForTimeout(250)
    }
    if (p.filas) {
      const fila = main.locator(p.filas).first()
      if (await fila.count()) {
        await tomar(`${p.n}-fila`, { fila }, { arriba: titulo })
        hechas.push(`${p.n}-fila`)
      }
    }
    if (p.boton) {
      const boton = main.getByRole('button', { name: p.boton, exact: true }).first()
      await tomar(`${p.n}-boton`, { boton }, { arriba: titulo })
      hechas.push(`${p.n}-boton`)
      if (p.ventana) {
        await boton.click()
        const ventana = pagina.locator('[role="dialog"], dialog[open]').last()
        await ventana.waitFor({ state: 'visible', timeout: 8000 })
        await pagina.waitForTimeout(500)
        await tomar(`${p.n}-ventana`, { ventana: ventana.locator('h1, h2, h3').first(), campo: ventana.locator('label, legend').first() })
        hechas.push(`${p.n}-ventana`)
        await pagina.keyboard.press('Escape')
        await pagina.waitForTimeout(300)
      }
    }
  }
  return hechas
}
