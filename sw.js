// Newest version when online, last saved copy when offline.
const CACHE = 'knowledge-map'
const FILES = ['./', 'style.css', 'sky.svg', 'fonts/barlow-latin-400-normal.woff2', 'fonts/barlow-latin-600-normal.woff2', 'fonts/barlow-latin-ext-400-normal.woff2', 'fonts/barlow-latin-ext-600-normal.woff2', 'fonts/old-standard-tt-latin-400-italic.woff2', 'fonts/old-standard-tt-latin-ext-400-italic.woff2', 'app.js', 'table.js', 'dev.js', 'review.js', 'actions.js', 'sort.js', 'library.js', 'panel.js', 'db.js', 'sync.js', 'supabase.sql', 'data/maps.json', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png']

self.addEventListener('install', e => {
  self.skipWaiting()
  e.waitUntil(caches.open(CACHE).then(async c => {
    await c.addAll(FILES)
    await c.addAll((await (await c.match('data/maps.json')).json()).map(f => 'data/' + f))
  }))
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
