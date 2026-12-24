// plantilla.mjs : el HTML del manual, con los colores y la letra del sistema.
// En los textos de puestos/*.mjs: **negrita** y [[Botón]] para el nombre de un botón.
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const AQUI = dirname(fileURLToPath(import.meta.url))
const LOGO = `data:image/png;base64,${readFileSync(join(AQUI, '..', '..', 'public', 'marca', 'logo-metal-work.png')).toString('base64')}`

const escapar = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const texto = (t) =>
  escapar(t)
    .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
    .replace(/\[\[(.+?)\]\]/g, '<span class="boton">$1</span>')
    .replace(/\n/g, '<br>')

const lista = (items) => `<ul>${items.map((i) => `<li>${texto(i)}</li>`).join('')}</ul>`

/** «Diseño e Ingeniería (Informe semanal, Órdenes de trabajo) y Consultas (Materiales)». */
export function menuEnPalabras(menu) {
  const partes = menu
    .filter((g) => g.pantallas.length && !['Reportar'].includes(g.titulo))
    .map((g) => {
      const nombres = g.pantallas.map((x) => x.nombre).join(', ')
      return g.titulo ? `**${g.titulo}** (${nombres})` : nombres
    })
  return partes.length > 1 ? `${partes.slice(0, -1).join(', ')} y ${partes.at(-1)}` : (partes[0] ?? '')
}

const CSS = `
@page { size: A4; }
* { box-sizing: border-box; }
html { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
body { margin: 0; font: 10.5px/1.5 "Liberation Sans", Arial, sans-serif; color: #1d232c; }
h1, h2, h3 { font-family: "Century Gothic", "URW Gothic", "Liberation Sans", Arial, sans-serif; color: #13467f; margin: 0; }
.cinta { display: flex; justify-content: space-between; align-items: flex-start; }
.sobre { font-size: 8px; letter-spacing: .14em; font-weight: 700; color: #13467f; }
.cinta h1 { font-size: 26px; color: #0e1b2c; margin-top: 2px; }
.sub { color: #4a5565; font-size: 11.5px; }
.raya { width: 46px; height: 3px; background: #d8262f; margin: 6px 0 12px; }
.logo { height: 40px; }
.ficha { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; background: #f3f5f8; border: 1px solid #dde3ea; border-radius: 6px; padding: 10px 12px; margin-bottom: 12px; }
.ficha .r { font-size: 7.5px; letter-spacing: .12em; color: #5b6472; font-weight: 700; text-transform: uppercase; }
.ficha .v { font-weight: 700; word-break: break-word; }
.ficha .n { color: #5b6472; font-size: 9px; }
.tres { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; margin: 12px 0; }
.caja { border: 1px solid #dde3ea; border-radius: 6px; padding: 8px 10px; }
.caja h3 { font-size: 11px; margin-bottom: 4px; display: flex; gap: 6px; align-items: center; }
.caja h3::before { content: ""; width: 8px; height: 8px; border-radius: 2px; background: var(--c, #13467f); }
.caja.ves { --c: #13467f; } .caja.reg { --c: #1f7a4d; } .caja.no { --c: #8a94a3; }
.caja ul { margin: 0; padding-left: 14px; }
/* La lista de lo nuevo puede ser larga: se parte entre puntos, no se va entera a la página 2 dejando media portada en blanco. */
.nuevo { background: #fff8e1; border: 1px solid #f0d58a; border-radius: 6px; padding: 8px 12px; margin: 10px 0; -webkit-box-decoration-break: clone; box-decoration-break: clone; }
.nuevo b.t { display: block; margin-bottom: 2px; break-after: avoid; }
.nuevo ul { margin: 0; padding-left: 16px; }
.nuevo li { break-inside: avoid; }
.nota { background: #eef3fa; border-left: 3px solid #13467f; padding: 6px 10px; margin: 8px 0; break-inside: avoid; }
h2, h3 { break-after: avoid; }
/* El menú en palabras va con la captura del Dashboard: no se parte entre dos páginas. */
p.menu { break-inside: avoid; break-after: avoid; }
h2 { font-size: 17px; margin: 18px 0 6px; }
h2.salto { break-before: page; margin-top: 0; }
.tarea { margin: 10px 0 16px; }
.tarea .cab { display: flex; gap: 8px; align-items: center; }
.num { display: inline-flex; width: 20px; height: 20px; border-radius: 50%; background: #13467f; color: #fff; font-weight: 700; align-items: center; justify-content: center; font-size: 10px; flex: none; }
.tarea h3 { font-size: 13.5px; color: #0e1b2c; }
.cuando { color: #5b6472; margin: 0 0 4px 28px; }
ol.pasos { list-style: none; padding: 0; margin: 0 0 6px 28px; counter-reset: p; }
ol.pasos li { counter-increment: p; position: relative; padding-left: 22px; margin: 3px 0; }
ol.pasos li::before { content: counter(p); position: absolute; left: 0; top: 1px; width: 15px; height: 15px; border-radius: 50%; border: 1px solid #13467f; color: #13467f; font-size: 8.5px; font-weight: 700; display: flex; align-items: center; justify-content: center; }
.boton { display: inline-block; background: #e4ecf7; color: #0e3560; border: 1px solid #c4d3e8; border-radius: 4px; padding: 0 5px; font-weight: 700; font-size: 9.5px; line-height: 1.5; }
figure { margin: 6px 0 4px; break-inside: avoid; }
figure img { width: 78%; margin: 0 auto; border: 1px solid #dde3ea; border-radius: 4px; display: block; }
figcaption { color: #5b6472; font-size: 9px; margin-top: 3px; text-align: center; }
.pantalla { break-inside: avoid; margin-bottom: 12px; }
.tarea { break-inside: avoid; }
.pantalla h3 { font-size: 13px; color: #0e1b2c; }
.pantalla .grupo { color: #5b6472; font-size: 8.5px; letter-spacing: .1em; text-transform: uppercase; font-weight: 700; }
.pantalla p { margin: 2px 0; }
.tabla { width: 100%; border-collapse: collapse; margin: 6px 0; break-inside: avoid; }
.tabla th { text-align: left; font-size: 8px; letter-spacing: .1em; color: #5b6472; border-bottom: 1px solid #c9d1dc; padding: 4px 6px; }
.tabla td { border-bottom: 1px solid #e6eaf0; padding: 5px 6px; vertical-align: top; }
.tabla td:first-child { font-weight: 700; width: 34%; }
.version { color: #5b6472; font-size: 9px; margin-top: 14px; border-top: 1px solid #dde3ea; padding-top: 6px; }
`

export function pagina({ puesto, menu, dashboard, tareas, pantallas, averias }) {
  const ficha = puesto.ficha
    .map(([r, v, n]) => `<div><div class="r">${escapar(r)}</div><div class="v">${texto(v)}</div>${n ? `<div class="n">${texto(n)}</div>` : ''}</div>`)
    .join('')
  // Las tres columnas de siempre, o tres propias (Garantías: quién registra, atiende y cierra).
  const cols = Array.isArray(puesto.columnas)
    ? puesto.columnas
    : puesto.columnas && [
        { titulo: 'Qué ves', tono: 'ves', items: puesto.columnas.ves },
        { titulo: 'Qué registras', tono: 'reg', items: puesto.columnas.registras },
        { titulo: 'Qué no te toca', tono: 'no', items: puesto.columnas.noTeToca },
      ]
  const columnas = cols ? `<div class="tres">${cols.map((c) => `<div class="caja ${c.tono ?? 'ves'}"><h3>${escapar(c.titulo)}</h3>${lista(c.items)}</div>`).join('')}</div>` : ''
  const nuevo = puesto.nuevo?.length ? `<div class="nuevo"><b class="t">Lo nuevo desde tu manual anterior</b>${lista(puesto.nuevo)}</div>` : ''
  const notaInicio = puesto.nota ? `<div class="nota">${texto(puesto.nota)}</div>` : ''

  const menuTexto = puesto.dashboard ?? `Arriba, «Te toca»: lo que espera por ti, con el enlace a cada pendiente. Tu menú: ${menuEnPalabras(menu)}.`
  const tareasHtml = tareas
    .map(
      (t, i) => `<div class="tarea">
        <div class="cab"><span class="num">${i + 1}</span><h3>${texto(t.titulo)}</h3></div>
        ${t.cuando ? `<p class="cuando">${texto(t.cuando)}</p>` : ''}
        <ol class="pasos">${t.pasos.map((x) => `<li>${texto(x)}</li>`).join('')}</ol>
        ${t.imagen ? `<figure><img src="${t.imagen}"><figcaption>${texto(t.captura.pie)}</figcaption></figure>` : ''}
      </div>`,
    )
    .join('')

  const pantallasHtml = pantallas
    .map(
      (x) => `<div class="pantalla">
        ${x.grupo ? `<div class="grupo">${escapar(x.grupo)}</div>` : ''}
        <h3>${escapar(x.titulo)}</h3>
        ${x.ayuda ? `<p><b>Para qué sirve.</b> ${escapar(x.ayuda)}</p>` : ''}
        ${x.nota ? `<p>${texto(x.nota)}</p>` : ''}
        ${x.botones.length ? `<p><b>Botones:</b> ${x.botones.map((b) => `<span class="boton">${escapar(b)}</span>`).join(' ')}</p>` : ''}
        <figure><img src="${x.imagen}"><figcaption>${escapar(x.titulo)}, con la cuenta de prueba del puesto.</figcaption></figure>
      </div>`,
    )
    .join('')

  // Casi todos tienen las dos pantallas en su grupo Reportar. Gerencia y SSOMA las llevan en otro grupo, con otro nombre.
  const enElMenu = (ruta) => {
    const grupo = menu.find((g) => g.pantallas.some((x) => x.ruta === ruta))
    return grupo && { grupo: grupo.titulo, nombre: grupo.pantallas.find((x) => x.ruta === ruta).nombre }
  }
  const [incidentes, lasAverias] = ['/ssoma', '/averias'].map(enElMenu)
  const enReportar = [incidentes, lasAverias].every((x) => x?.grupo === 'Reportar')
  const dondeSeReporta = enReportar
    ? 'Al final de tu menú, en el grupo Reportar, tienes dos pantallas que tienen todos los puestos.'
    : `Todos los puestos pueden reportar. En tu menú, los incidentes están en **${incidentes?.nombre}** (${incidentes?.grupo}) y las averías en **${lasAverias?.nombre}** (${lasAverias?.grupo}).`
  const reportar = averias
    ? `<div class="tarea"><h2>Reportar, como todos los puestos</h2>
      <p>${texto(dondeSeReporta)}</p>
      <ol class="pasos">
        <li><b>Reportar incidente</b>: un accidente, un casi accidente o una condición insegura. Toca [[Reportar incidente]], cuenta qué pasó, dónde y pon fotos si puedes. Le llega a SSOMA al instante con su número. Quién reportó lo ven solo SSOMA y Gerencia: tu área ve el hecho, no tu nombre.</li>
        <li><b>Reportar avería</b>: una máquina o herramienta que falla o está por fallar. Toca [[Reportar avería]], elige el equipo y cuenta qué hace. Si el equipo no sale en la lista, toca «No está en la lista», escribe qué equipo es y elige su área: Mantenimiento confirma cuál es al atenderlo. Le llega a Mantenimiento y al responsable del área del equipo; si es un riesgo para las personas, también a SSOMA.</li>
        <li>${enReportar ? 'En las dos pantallas ves abajo tus reportes y en qué va cada uno.' : 'En las dos pantallas ves en qué va cada reporte.'} Cuando Mantenimiento cierra tu avería, te toca decir si quedó bien o si sigue fallando.</li>
      </ol>
      ${enReportar ? '<div class="nota"><b>Si eres el jefe de tu área</b>, en el mismo grupo aparece <b>Mi informe mensual</b>: cada mes anotas el resultado de cada objetivo que fijó RR. HH. (el logro sale solo), si se cumplió cada función del MOF, las dificultades, tu plan y la evidencia. Guardas el borrador y lo envías a RR. HH.; vence el día 5 del mes siguiente y «Te toca» te lo recuerda.</div>' : ''}
      <figure><img src="${averias}"><figcaption>${escapar(lasAverias?.nombre ?? 'Reportar avería')}: arriba el botón, abajo los reportes y en qué van.</figcaption></figure></div>`.replace(/\[\[(.+?)\]\]/g, '<span class="boton">$1</span>')
    : ''

  // Lo común a todos los puestos: la campana, los avisos en el celular y qué hacer si una pantalla no abre.
  const avisosYFallas = dashboard
    ? `<div class="nota"><b>La campana.</b> El aviso que te pide algo se quita solo cuando ese trabajo ya se hizo o se anuló, lo hayas hecho tú u otra persona. El que solo te cuenta algo se queda hasta que lo leas. Si un aviso se repite, queda el último. Al tocarlo, la pantalla baja a su fila y la marca con un recuadro azul; si ya no está ahí, te lo dice.<br>
      <b>En el celular.</b> Si cierras sesión, los avisos se apagan en ese celular: al volver a entrar, toca <b>Activar</b> arriba.<br>
      <b>Si pierdes tu celular</b>, avisa enseguida al administrador. Te cambia la contraseña y tu cuenta se cierra en todos tus aparatos, también en el perdido. Entras con la contraseña nueva y vuelves a activar los avisos.<br>
      <b>Si al enviar sale «No se envió: tu sesión se cerró»</b>, no recargues la pantalla: perderías lo que escribiste. Abre otra pestaña, entra con tu contraseña, vuelve a la primera y envíalo otra vez.<br>
      <b>Si sale «Esta pantalla no se pudo abrir»</b>, toca <b>Reintentar</b>. El resto del menú sigue funcionando. Si vuelve a pasar, avisa al administrador con el código que sale en la pantalla.</div>`
    : ''

  const seccionesHtml = (alFinal) =>
    (puesto.secciones ?? [])
      .filter((s) => Boolean(s.alFinal) === alFinal)
      .map((s) => `<h2>${escapar(s.titulo)}</h2>${(s.parrafos ?? []).map((q) => `<p>${texto(q)}</p>`).join('')}${s.pasos ? `<ol class="pasos">${s.pasos.map((x) => `<li>${texto(x)}</li>`).join('')}</ol>` : ''}${s.tabla ? `<table class="tabla"><thead><tr>${s.tabla[0].map((c) => `<th>${escapar(c)}</th>`).join('')}</tr></thead><tbody>${s.tabla.slice(1).map((r) => `<tr>${r.map((c) => `<td>${texto(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>` : ''}`)
      .join('')

  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Manual de uso · ${escapar(puesto.titulo)}</title><style>${CSS}</style></head><body>
  <div class="cinta"><div><div class="sobre">METAL WORK PERÚ · SISTEMA DE GESTIÓN · MANUAL DE USO</div><h1>${escapar(puesto.titulo)}</h1><div class="sub">${texto(puesto.subtitulo)}</div><div class="raya"></div></div><img class="logo" src="${LOGO}"></div>
  <div class="ficha">${ficha}</div>
  <p>${texto(puesto.intro)}</p>
  ${columnas}
  ${notaInicio}
  ${nuevo}
  ${seccionesHtml(false)}
  ${dashboard ? `<h2>Tu Dashboard y tu menú</h2>
  <p class="menu">${texto(menuTexto)}</p>
  <figure><img src="${dashboard}"><figcaption>El Dashboard: «Te toca» arriba, con el enlace a cada pendiente. A la izquierda, tu menú; los globos cuentan lo que espera por ti.</figcaption></figure>
  ${avisosYFallas}` : ''}
  ${tareas.length ? `<h2>Lo que haces, paso a paso</h2>${tareasHtml}` : ''}
  ${pantallas.length ? `<h2 class="salto">${puesto.soloRutas ? 'Sus pantallas' : 'Todas tus pantallas, una por una'}</h2><p>${puesto.soloRutas ? '' : 'En el orden de tu menú. '} «Para qué sirve» es el texto que la misma pantalla muestra al tocar el ícono ⓘ junto a su título.</p>${pantallasHtml}` : ''}
  ${reportar}
  ${seccionesHtml(true)}
  <p class="version">Versión del ${escapar(puesto.version ?? '23 de diciembre de 2026')}, con el sistema publicado ese día en metalworkperu.app. Las capturas son del banco de pruebas: sus clientes, placas y números son de demostración. Si una pantalla cambió o algo no coincide, avisa al administrador del sistema.</p>
  </body></html>`
}
