// Newest version when online, last saved copy when offline.
const CACHE = 'knowledge-map'
const FILES = ['./', 'style.css', 'app.js', 'data/product.json', 'data/shop.json', 'data/course.json', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png']

self.addEventListener('install', e => {
  self.skipWaiting()
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)))
})
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()))
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return
  e.respondWith((async () => {
    const cache = await caches.open(CACHE)
    try {
      const fresh = await fetch(e.request)
      if (fresh.ok) await cache.put(e.request, fresh.clone())
      return fresh
    } catch (error) {
      const saved = await cache.match(e.request, {ignoreSearch: true})
      if (saved) return saved
      throw error
    }
  })())
})
