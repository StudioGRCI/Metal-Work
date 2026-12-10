/*
 * El trabajador de la aplicación instalada. Hace dos cosas:
 *
 * 1. Si el taller se queda sin señal y alguien abre una pantalla, en vez del
 *    dinosaurio del navegador sale una página propia que dice qué pasa y qué
 *    hacer.
 * 2. Muestra los avisos que llegan al celular con la aplicación cerrada
 *    (migración 20261209100000), y al tocar uno abre su pantalla.
 *
 * NO guarda ninguna pantalla del sistema: son datos reales de la empresa,
 * cambian a cada rato y dependen de quién entró. Lo único guardado es la
 * página «sin conexión», que es estática y no tiene datos. Todo lo demás va
 * siempre a la red, como si este archivo no existiera.
 *
 * Al cambiar este archivo, subir VERSION: el navegador instala el nuevo y
 * borra la copia vieja de la página.
 */
const VERSION = 'metal-work-2'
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
// La función `avisos-al-celular` manda { id, titulo, cuerpo, sinLeer }. El
// navegador exige mostrar algo por cada aviso que llega: si el contenido no se
// pudiera leer, sale igual uno genérico que lleva a la lista.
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
    // El mismo aviso no se apila dos veces si llega repetido.
    tag: id ?? undefined,
    data: { url: id ? `/avisos/abrir/${id}` : '/avisos' },
  })
  // El número sobre el ícono de la aplicación instalada, donde el sistema lo deja.
  const numero =
    typeof aviso.sinLeer === 'number' && 'setAppBadge' in self.navigator
      ? self.navigator.setAppBadge(aviso.sinLeer).catch(() => {})
      : Promise.resolve()
  evento.waitUntil(Promise.all([mostrar, numero]))
})

// Tocar el aviso: si la aplicación ya está abierta, la trae al frente y la
// lleva a la pantalla del aviso; si no, la abre ahí.
self.addEventListener('notificationclick', (evento) => {
  evento.notification.close()
  const destino = new URL(evento.notification.data?.url || '/avisos', self.location.origin).href
  evento.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((ventanas) => {
      const abierta = ventanas.find((v) => new URL(v.url).origin === self.location.origin)
      if (abierta) {
        return abierta.focus().then((v) => (v && 'navigate' in v ? v.navigate(destino) : self.clients.openWindow(destino)))
      }
      return self.clients.openWindow(destino)
    }),
  )
})
