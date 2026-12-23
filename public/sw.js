/*
 * El trabajador de la aplicación instalada. Hace dos cosas:
 *
 * 1. Si el taller se queda sin señal y alguien abre una pantalla, en vez del
 *    dinosaurio del navegador sale una página propia que dice qué pasa y qué
 *    hacer.
 * 2. Muestra los avisos que llegan al celular con la aplicación cerrada
 *    (migración 20261210200000), y al tocar uno abre su pantalla.
 *
 * NO guarda ninguna pantalla del sistema: son datos reales de la empresa,
 * cambian a cada rato y dependen de quién entró. Lo único guardado es la
 * página «sin conexión», que es estática y no tiene datos. Todo lo demás va
 * siempre a la red, como si este archivo no existiera.
 *
 * Al cambiar este archivo, subir VERSION: el navegador instala el nuevo y
 * borra la copia vieja de la página.
 */
const VERSION = 'metal-work-4'
const SIN_CONEXION = '/sin-conexion.html'

self.addEventListener('install', (evento) => {
  evento.waitUntil(
    caches
      .open(VERSION)
      .then((cache) => cache.addAll([SIN_CONEXION, '/iconos/icono-192.png']))
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (evento) => {
  evento.waitUntil(
    caches
      .keys()
      .then((nombres) => Promise.all(nombres.filter((n) => n !== VERSION).map((n) => caches.delete(n))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (evento) => {
  // Solo las pantallas que se abren. Datos, fotos, acciones: ni se tocan.
  if (evento.request.mode !== 'navigate') return

  evento.respondWith(
    fetch(evento.request).catch(() =>
      caches.match(SIN_CONEXION).then((pagina) => pagina ?? Response.error()),
    ),
  )
})

// ------------------------------------------------------------------ los avisos en el celular
// La función `avisos-al-celular` manda { id, usuario, titulo, cuerpo, ruta,
// origen, sinLeer }. El navegador exige mostrar algo por cada aviso que llega:
// si el contenido no se pudiera leer, sale igual uno genérico que lleva a la lista.
self.addEventListener('push', (evento) => {
  let aviso = {}
  try {
    aviso = evento.data ? evento.data.json() : {}
  } catch {
    aviso = {}
  }
  const id = typeof aviso.id === 'string' ? aviso.id : null
  const mostrar = self.registration.showNotification(aviso.titulo || 'Tienes un aviso nuevo en Metal Work', {
    body: aviso.cuerpo || '',
    icon: '/iconos/icono-192.png',
    badge: '/iconos/insignia-96.png',
    lang: 'es-PE',
    // El mismo aviso no se apila dos veces si llega repetido, pero suena: vuelve
    // cuando se reabre con algo nuevo (más archivos DXF), y sin `renotify` el
    // celular lo cambiaba callado. Va solo con `tag`: sin ella, el navegador lo rechaza.
    ...(id ? { tag: id, renotify: true } : {}),
    data: {
      url: id ? `/avisos/abrir/${id}` : '/avisos',
      id,
      usuario: typeof aviso.usuario === 'string' ? aviso.usuario : null,
      ruta: typeof aviso.ruta === 'string' ? aviso.ruta : null,
      origen: typeof aviso.origen === 'string' ? aviso.origen : null,
    },
  })
  // El número sobre el ícono de la aplicación instalada, donde el sistema lo deja.
  const numero =
    typeof aviso.sinLeer === 'number' && 'setAppBadge' in self.navigator
      ? self.navigator.setAppBadge(aviso.sinLeer).catch(() => {})
      : Promise.resolve()
  evento.waitUntil(Promise.all([mostrar, numero]))
})

/**
 * Le pide a la pantalla abierta que abra el aviso ella misma, como desde la
 * campana: así no se recarga y no se pierde lo que se está escribiendo
 * (`AbrirAvisoDelCelular`). Contesta si lo tomó; si en 1,5 s no contesta (una
 * pantalla fuera del sistema), no lo tomó.
 */
function pedirQueLoAbra(ventana, datos) {
  return new Promise((listo) => {
    const canal = new MessageChannel()
    const tope = setTimeout(() => listo(false), 1500)
    canal.port1.onmessage = () => {
      clearTimeout(tope)
      listo(true)
    }
    ventana.postMessage(
      { tipo: 'metal-work:abrir-aviso', id: datos.id, usuario: datos.usuario, ruta: datos.ruta, origen: datos.origen },
      [canal.port2],
    )
  })
}

// Tocar el aviso: si la aplicación ya está abierta, la trae al frente y le
// pide que lo abra; si no lo toma, la lleva a la pantalla del aviso; si no
// hay ninguna abierta, la abre ahí.
self.addEventListener('notificationclick', (evento) => {
  evento.notification.close()
  const datos = evento.notification.data || {}
  const destino = new URL(datos.url || '/avisos', self.location.origin).href
  evento.waitUntil(
    (async () => {
      const ventanas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      const nuestras = ventanas.filter((v) => new URL(v.url).origin === self.location.origin)
      const abierta = nuestras.find((v) => v.focused) || nuestras.find((v) => v.visibilityState === 'visible') || nuestras[0]
      if (!abierta) return self.clients.openWindow(destino)
      const enFrente = await abierta.focus().catch(() => abierta)
      if (datos.id && (await pedirQueLoAbra(enFrente || abierta, datos))) return
      if (enFrente && 'navigate' in enFrente) {
        const fue = await enFrente.navigate(destino).catch(() => null)
        if (fue) return
      }
      return self.clients.openWindow(destino)
    })(),
  )
})
