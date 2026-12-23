/**
 * El plano general INVENTADO de «Cómo poner el diseño de un código interno» (PR 420): una hoja con un
 * furgón dibujado aquí con líneas (de costado y de atrás), su marco y su rótulo, y una segunda hoja de
 * detalles. No lleva medidas: la revisión lee una cota con decimales como un importe. No es el plano de
 * ninguna unidad.
 */

const rueda = (x, y, r = 34) =>
  `<circle cx="${x}" cy="${y}" r="${r}"/><circle cx="${x}" cy="${y}" r="${r * 0.55}"/><circle cx="${x}" cy="${y}" r="${r * 0.14}"/>`

const FURGON = `<svg viewBox="0 0 1500 640" fill="none" stroke="#111" stroke-width="4" stroke-linejoin="round" xmlns="http://www.w3.org/2000/svg">
  <path d="M40 470 V330 L110 200 H200 V470 Z M70 320 L120 225 H180 V320 Z"/>
  <rect x="225" y="120" width="760" height="330"/>
  ${[415, 605, 795].map((x) => `<path d="M${x} 120 V450"/>`).join('')}
  <path d="M225 138 H985 M225 432 H985" stroke-width="2"/>
  <rect x="200" y="455" width="790" height="26"/>
  ${rueda(120, 500)}${rueda(780, 500)}${rueda(870, 500)}
  <rect x="1130" y="120" width="300" height="330"/>
  <path d="M1280 120 V450 M1262 260 V320 M1298 260 V320" />
  <rect x="1150" y="455" width="260" height="26"/>
  <rect x="1155" y="466" width="46" height="66"/><rect x="1359" y="466" width="46" height="66"/>
  <path d="M20 536 H1480" stroke-width="2"/>
</svg>`

/** El plano en PDF, armado con el navegador del banco. `rotulo` va en el recuadro de abajo. */
export async function planoDePrueba(contexto, rotulo) {
  const pagina = await contexto.newPage()
  await pagina.setContent(`<!doctype html><style>
      @page { size: 420mm 297mm; margin: 0 } body { margin: 0; font: 6mm Arial, sans-serif; color: #111 }
      section { position: relative; box-sizing: border-box; width: 420mm; height: 296mm; padding: 8mm; break-after: page }
      div { box-sizing: border-box; height: 100%; border: 1mm solid #111; display: grid; place-items: center }
      svg { width: 370mm } p { position: absolute; right: 8mm; bottom: 8mm; margin: 0; padding: 4mm 6mm; border: 1mm solid #111; background: #fff }
      b { position: absolute; top: 220mm; font-weight: 400 } .costado { left: 120mm } .atras { left: 320mm }
    </style>
    <section><div>${FURGON}</div><b class="costado">Vista de costado</b><b class="atras">Vista de atrás</b><p>PLANO GENERAL · ${rotulo}</p></section>
    <section><div>DETALLES</div><p>DETALLES · ${rotulo}</p></section>`)
  const buffer = await pagina.pdf({ width: '420mm', height: '297mm', printBackground: true })
  await pagina.close()
  return { name: `Plano general ${rotulo.toLowerCase()}.pdf`, mimeType: 'application/pdf', buffer }
}
