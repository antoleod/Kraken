// Guarda la interfaz para abrir sin conexión. Primero la red: así siempre se ve la última versión. Nunca guarda la API.
// Lo pesado (pdf.js y la letra de lectura) se guarda la primera vez que se usa.
const CACHE = 'kraken-3'
const SHELL = ['./', './app.js', './api.js', './local-store.js', './ui.js', './field.js', './currents.js', './demo.js', './state.js', './session.js', './panel.js', './picker.js', './work.js', './diff.js', './pdf.js', './platform.js', './style.css', './core/engine.js', './core/rules.js', './vendor/fonts/mona-sans.woff2', './icon.svg', './icon-192.png', './manifest.webmanifest']
const api = new URL('api/', self.registration.scope).pathname

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()))
})
self.addEventListener('activate', e => {
  // En GitHub Pages el origen es compartido con otras apps: solo se borran las cachés de Kraken.
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('kraken-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()))
})
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url)
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith(api)) return
  e.respondWith((async () => {
    const cache = await caches.open(CACHE)
    try {
      const res = await fetch(e.request)
      if (res.ok) e.waitUntil(cache.put(e.request, res.clone()))
      return res
    } catch (err) {
      const hit = await cache.match(e.request, { ignoreSearch: true }) ?? (e.request.mode === 'navigate' ? await cache.match('./') : null)
      if (hit) return hit
      throw err
    }
  })())
})
