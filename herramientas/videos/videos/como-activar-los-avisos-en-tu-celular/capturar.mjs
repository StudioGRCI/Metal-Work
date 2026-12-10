/**
 * Las capturas de «Cómo activar los avisos en tu celular», con la cuenta de
 * prueba de Almacén (`almacen.local@metalwork.test`) en el banco local, en la
 * pantalla de un teléfono Android con la aplicación instalada
 * (`abrir({ telefono: true })`: la tarea solo existe en el celular, y el video
 * sigue siendo horizontal).
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-activar-los-avisos-en-tu-celular/capturar.mjs horizontal
 *
 * Vale para cualquier puesto: el bloque de los avisos es el mismo en todos.
 * Pide la base del banco con `avisos.servicio_de_prueba = 'push.banco.test'`
 * (lo pone `herramientas/banco/probar-avisos-en-el-celular.mjs`).
 *
 * Lo que el banco no tiene se imita aquí, como en esa prueba:
 *   - El servicio de avisos de Google: la suscripción del navegador da una
 *     dirección de `push.banco.test`, que la base del banco acepta.
 *   - pg_net y el Vault: dos esquemas de mentira mientras dura la captura (se
 *     quitan al final); el envío de prueba lo anota este script como lo haría
 *     la función, cuando la base lo pide.
 *   - La ventana del permiso: es del sistema del celular y no se puede
 *     capturar. Se dibuja una sencilla, con las palabras que dice Android
 *     («Permitir» y «No permitir»), y se dice así al entregar el video.
 */
import { abrir, cenido, cerrar, enLaBaseDelBanco, formatoPedido } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const SERVICIO = 'push.banco.test'
const CUENTA = 'almacen'

if (enLaBaseDelBanco("select current_setting('avisos.servicio_de_prueba', true)") !== SERVICIO) {
  console.error(`La base del banco no nombra ${SERVICIO}: alter database mw_demo set avisos.servicio_de_prueba = '${SERVICIO}', y reinicia servidor.mjs.`)
  process.exit(2)
}
if (enLaBaseDelBanco("select (to_regnamespace('net') is not null or to_regnamespace('vault') is not null)::text") === 'true') {
  console.error('El banco ya tiene net o vault: esta captura los imita y no los pisa.')
  process.exit(2)
}
const yo = enLaBaseDelBanco(`select id from public.usuarios where correo = '${CUENTA}.local@metalwork.test'`)
// Empieza sin celulares anotados y sin la prueba del último minuto, que la base no repite.
enLaBaseDelBanco(`delete from public.aparatos_de_avisos where usuario_id = '${yo}'`)
enLaBaseDelBanco(
  `update public.notificaciones set creado_en = creado_en - interval '1 hour' where usuario_id = '${yo}' and origen_tabla = 'aparatos_de_avisos' and creado_en > now() - interval '1 minute'`,
)
enLaBaseDelBanco(`
  create schema net;
  create table net.llamadas (en timestamptz default clock_timestamp(), url text, body jsonb, headers jsonb);
  create function net.http_post(url text, body jsonb, headers jsonb, timeout_milliseconds integer)
  returns bigint language sql as $$ insert into net.llamadas (url, body, headers) values (url, body, headers); select 1::bigint $$;
  create schema vault;
  create table vault.decrypted_secrets (name text, decrypted_secret text);
  insert into vault.decrypted_secrets values
    ('avisos_celular_url', 'https://funciones.banco.test/avisos-al-celular'),
    ('avisos_celular_secreto', 'secreto-del-banco');`)

/**
 * El navegador del teléfono: la aplicación instalada, el permiso que pide la
 * ventana dibujada y la suscripción de mentira. `banco:permiso` y
 * `banco:iphone` en el almacenamiento de la página cambian lo que se muestra
 * entre una toma y otra.
 */
function telefonoDeMentira({ servicio }) {
  const iphone = localStorage.getItem('banco:iphone') === 'si'
  if (iphone) {
    Object.defineProperty(Navigator.prototype, 'userAgent', {
      get: () => 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
    })
    // Safari del iPhone, sin agregarla a inicio, no tiene avisos.
    delete window.PushManager
    return
  } else {
    // Instalada: la abrió desde su ícono.
    const original = window.matchMedia.bind(window)
    window.matchMedia = (q) =>
      q.includes('display-mode: standalone') ? { matches: true, media: q, addEventListener() {}, removeEventListener() {}, onchange: null } : original(q)
  }
  Object.defineProperty(Notification, 'permission', { get: () => localStorage.getItem('banco:permiso') ?? 'default' })
  // La ventana del permiso, dibujada: la del sistema no se puede capturar.
  Notification.requestPermission = () =>
    new Promise((listo) => {
      const fondo = document.createElement('div')
      fondo.setAttribute('data-permiso-dibujado', '')
      fondo.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:rgba(0,0,0,.45);display:flex;align-items:flex-end;justify-content:center;padding:16px;font-family:Roboto,Arial,sans-serif'
      fondo.innerHTML = `
        <div style="width:100%;max-width:360px;margin-bottom:24px;background:#f3f5f8;border-radius:28px;padding:24px 22px 16px;box-shadow:0 10px 30px rgba(0,0,0,.3);text-align:center">
          <div style="width:40px;height:40px;margin:0 auto 14px;border-radius:12px;background:#13467f;color:#fff;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:18px">MW</div>
          <p style="margin:0 0 20px;font-size:17px;line-height:1.35;color:#1b1f24">¿Permitir que <b>Metal Work</b> te envíe notificaciones?</p>
          <button data-respuesta="granted" style="display:block;width:100%;border:0;border-radius:24px;background:#13467f;color:#fff;font-size:16px;padding:12px;margin-bottom:8px">Permitir</button>
          <button data-respuesta="denied" style="display:block;width:100%;border:0;border-radius:24px;background:transparent;color:#13467f;font-size:16px;padding:12px">No permitir</button>
        </div>`
      fondo.addEventListener('click', (e) => {
        const respuesta = e.target instanceof HTMLElement ? e.target.dataset.respuesta : null
        if (!respuesta) return
        localStorage.setItem('banco:permiso', respuesta)
        fondo.remove()
        listo(respuesta)
      })
      document.body.append(fondo)
    })
  const CLAVE = 'banco:suscripcion'
  const comoSuscripcion = (d) => ({
    endpoint: d.endpoint,
    options: { applicationServerKey: new Uint8Array(d.clave).buffer, userVisibleOnly: true },
    toJSON: () => ({ endpoint: d.endpoint, keys: { p256dh: d.p256dh, auth: d.auth } }),
    unsubscribe: async () => (localStorage.removeItem(CLAVE), true),
  })
  PushManager.prototype.getSubscription = async function () {
    const d = localStorage.getItem(CLAVE)
    return d ? comoSuscripcion(JSON.parse(d)) : null
  }
  PushManager.prototype.subscribe = async function (opciones) {
    if (Notification.permission !== 'granted') throw new DOMException('Registration failed - permission denied', 'NotAllowedError')
    const aleatorio = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('')
    const d = {
      endpoint: `https://${servicio}/${aleatorio()}`,
      p256dh: `B${aleatorio()}${aleatorio()}${aleatorio()}${aleatorio()}`.slice(0, 87),
      auth: aleatorio().slice(0, 22),
      clave: Array.from(new Uint8Array(opciones.applicationServerKey)),
    }
    localStorage.setItem(CLAVE, JSON.stringify(d))
    return comoSuscripcion(d)
  }
}

try {
  const { pagina, ir, tomar } = await abrir({
    video: import.meta.url,
    formato,
    cuenta: CUENTA,
    telefono: true,
    alPreparar: (contexto) => contexto.addInitScript(telefonoDeMentira, { servicio: SERVICIO }),
  })
  // El aviso de prueba de antes (la campana dice cuántos hay sin leer): no hace falta para la tarea.
  const recargar = async () => {
    await pagina.reload({ waitUntil: 'networkidle' })
    await pagina.waitForTimeout(600)
  }
  const abrirMas = async () => {
    await pagina.locator('[data-barra-inferior] button').filter({ hasText: 'Más' }).tap()
    const mas = pagina.getByRole('dialog', { name: 'Tus secciones' })
    await mas.waitFor()
    return mas
  }

  // 1. Recién instalada: arriba, el aviso para activarlos; abajo, «Más».
  await ir('/')
  await recargar()
  const banda = pagina.locator('[data-aviso-activar-avisos]')
  await banda.waitFor()
  await tomar('01-banda', { banda, mas: pagina.locator('[data-barra-inferior] button').filter({ hasText: 'Más' }) }, { arriba: pagina.locator('body') })

  // 2. En «Más», al final: «Avisos en el celular».
  let mas = await abrirMas()
  const activar = mas.getByRole('button', { name: 'Activar avisos en este celular' })
  await activar.waitFor()
  await tomar('02-activar', { activar, bloque: mas.locator('[data-avisos-celular]') })

  // 3. Al tocar «Activar», el celular pide el permiso.
  await activar.tap()
  const permiso = pagina.locator('[data-permiso-dibujado]')
  await permiso.waitFor()
  const permitir = permiso.getByRole('button', { name: 'Permitir', exact: true })
  await tomar('03-permiso', { permitir })

  // 4. Con el permiso, queda anotado.
  await permitir.tap()
  const listo = mas.getByText(/^Listo: este celular quedó anotado/)
  await listo.waitFor({ timeout: 15000 })
  await listo.evaluate((el) => el.scrollIntoView({ block: 'center' }))
  const probar = mas.getByRole('button', { name: 'Enviarme uno de prueba' })
  await tomar('04-activo', { listo: cenido(listo), probar })

  // 5. El aviso de prueba: la base llama a la función (de mentira) y este script anota lo que ella anotaría.
  await probar.tap()
  for (let i = 0; i < 50 && enLaBaseDelBanco('select count(*) from net.llamadas') === '0'; i++) await pagina.waitForTimeout(200)
  enLaBaseDelBanco(
    `update public.aparatos_de_avisos set ultimo_intento_en = now(), ultimo_envio_en = now(), ultimo_error = null where usuario_id = '${yo}' and endpoint like 'https://${SERVICIO}/%'`,
  )
  const salio = mas.getByText(/^Salió a tu celular/)
  await salio.waitFor({ timeout: 30000 })
  // Al pie de «Más»: se lleva al centro, o la línea queda cortada por el borde de la pantalla.
  await salio.evaluate((el) => el.scrollIntoView({ block: 'center' }))
  await tomar('05-salio', { salio: cenido(salio) })

  // 6. Si tocó «No permitir»: el celular ya no vuelve a preguntar, y el bloque dice dónde se activa.
  await pagina.keyboard.press('Escape')
  await pagina.evaluate(() => {
    localStorage.setItem('banco:permiso', 'denied')
    localStorage.removeItem('banco:suscripcion')
  })
  enLaBaseDelBanco(`delete from public.aparatos_de_avisos where usuario_id = '${yo}'`)
  await recargar()
  mas = await abrirMas()
  const bloqueado = mas.locator('[data-avisos-celular="bloqueado"]')
  await bloqueado.waitFor()
  await tomar('06-bloqueado', { como: cenido(bloqueado.getByText(/^Para activarlos/)) })

  // 7. En el iPhone, desde Safari: primero se agrega a inicio.
  await pagina.keyboard.press('Escape')
  await pagina.evaluate(() => {
    localStorage.setItem('banco:iphone', 'si')
    localStorage.removeItem('banco:permiso')
  })
  await recargar()
  mas = await abrirMas()
  const iphone = mas.locator('[data-avisos-celular="iphone-sin-instalar"]')
  await iphone.waitFor()
  await tomar('07-iphone', { iphone: cenido(iphone.getByText(/^En el iPhone los avisos/)) })
} finally {
  await cerrar()
  enLaBaseDelBanco('drop schema if exists net cascade; drop schema if exists vault cascade')
}
console.log(`Capturas de ${formato} listas.`)
