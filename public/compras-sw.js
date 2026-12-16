importScripts('/compras-offline-assets.js?v=3', '/compras-offline-db.js?v=3')

const cachePrefix = 'cab-compras-shell-'
const cacheName = cachePrefix + self.comprasOfflineAssets.version
const page = '/compras'

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName)
    await cache.addAll([page, ...self.comprasOfflineAssets.urls].map((url) => new Request(url, { cache: 'reload' })))
    await self.skipWaiting()
  })())
})

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith(cachePrefix) && key !== cacheName) await caches.delete(key)
    }
    await self.clients.claim()
  })())
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== self.location.origin) return
  if (request.mode === 'navigate' && [page, page + '/'].includes(url.pathname)) {
    event.respondWith((async () => {
      try {
        const response = await fetch(request, { cache: 'no-store', signal: AbortSignal.timeout(4000) })
        if (response.ok || response.status < 500) return response
      } catch {}
      const cache = await caches.open(cacheName)
      return await cache.match(page) || Response.error()
    })())
    return
  }
  const asset = url.pathname + url.search
  if (self.comprasOfflineAssets.urls.includes(asset)) {
    event.respondWith((async () => {
      const cache = await caches.open(cacheName)
      return await cache.match(asset) || fetch(request)
    })())
  }
})

self.addEventListener('sync', (event) => {
  if (event.tag !== self.comprasOffline.syncTag) return
  event.waitUntil((async () => {
    const result = await self.comprasOffline.synchronize()
    if (result === 'retry') throw new Error('El servidor todavía no está disponible.')
  })())
})
