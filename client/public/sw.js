/* Phase 27: installable app shell, offline fallback, browser push and updates. */
const VERSION = 'atelier-v1'
const SHELL_CACHE = `${VERSION}-shell`
const RUNTIME_CACHE = `${VERSION}-runtime`
const SHELL = ['/', '/offline.html', '/favicon.svg', '/manifest.webmanifest']

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.addAll(SHELL))
      .catch(() => undefined),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => !key.startsWith(VERSION)).map((key) => caches.delete(key))),
      )
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') self.skipWaiting()
})

function isCacheable(request) {
  if (request.method !== 'GET') return false
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return false
  if (url.pathname.startsWith('/api') || url.pathname.startsWith('/uploads')) return false
  if (url.pathname.startsWith('/socket.io')) return false
  if (url.pathname === '/config.js') return false
  return true
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (!isCacheable(request)) return

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone()
          caches.open(RUNTIME_CACHE).then((cache) => cache.put(request, copy)).catch(() => {})
          return response
        })
        .catch(async () => {
          const cached = await caches.match(request)
          return cached || caches.match('/offline.html')
        }),
    )
    return
  }

  event.respondWith(
    caches.match(request).then((cached) => {
      const network = fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone()
            caches.open(RUNTIME_CACHE).then((cache) => cache.put(request, copy)).catch(() => {})
          }
          return response
        })
        .catch(() => cached)
      return cached || network
    }),
  )
})

/* Browser push. In-app notifications work without this. */
self.addEventListener('push', (event) => {
  if (!event.data) return
  let payload = {}
  try {
    payload = event.data.json()
  } catch {
    payload = { title: 'The Cake Atelier', body: event.data.text() }
  }

  const title = payload.title || 'The Cake Atelier'
  const options = {
    body: payload.body || '',
    icon: '/favicon.svg',
    badge: '/favicon.svg',
    tag: payload.notificationId || payload.type || 'atelier-update',
    renotify: true,
    data: {
      url: payload.url || '/account/notifications',
      notificationId: payload.notificationId || null,
    },
  }

  event.waitUntil(self.registration.showNotification(title, options))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const requested = new URL(
    event.notification.data?.url || '/account/notifications',
    self.location.origin,
  )
  const target =
    requested.origin === self.location.origin
      ? requested
      : new URL('/account/notifications', self.location.origin)
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      const existing = clients.find((client) => new URL(client.url).origin === target.origin)
      if (existing) {
        existing.focus()
        return existing.navigate(target.href)
      }
      return self.clients.openWindow(target.href)
    }),
  )
})
