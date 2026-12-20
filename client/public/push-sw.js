/* Browser push for the storefront. In-app notifications work without this. */
self.addEventListener('install', () => {
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim())
})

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
  const requested = new URL(event.notification.data?.url || '/account/notifications', self.location.origin)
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
